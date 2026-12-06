const http = require("http");
const mysql = require("mysql2");

const fs = require("fs");
const path = require("path");
const md = require("markdown-it")();

const promClient = require("prom-client");
promClient.collectDefaultMetrics();

const httpRequestsTotal = new promClient.Counter({
    name: "http_requests_total",
    help: "Liczba obsłużonych żądań HTTP",
    labelNames: ["method", "route", "status_code"],
});

const httpRequestDurationSeconds = new promClient.Histogram({
    name: "http_request_duration_seconds",
    help: "Czas obsługi żądań HTTP w sekundach",
    labelNames: ["method", "route", "status_code"],
    buckets: [0.01, 0.05, 0.1, 0.3, 0.5, 1, 2],
});

const recipeEventsTotal = new promClient.Counter({
    name: "recipe_events_total",
    help: "Zdarzenia domenowe i błędy operacji na przepisach",
    labelNames: ["action", "result"],
});

const alertsTriggeredTotal = new promClient.Counter({
    name: "alerts_triggered_total",
    help: "Liczba wyzwolonych alertów zapisanych w bazie",
    labelNames: ["rule", "severity"],
});

const EVENT_WINDOW_MS = 60 * 1000;
const ALERT_COOLDOWN_MS = 30 * 1000;
const eventStream = [];
const lastAlertTimestamp = {};

const triggerAlert = (ruleName, severity, message, eventCount) => {
    const now = Date.now();
    if (
        lastAlertTimestamp[ruleName] &&
        now - lastAlertTimestamp[ruleName] < ALERT_COOLDOWN_MS
    ) {
        return;
    }
    lastAlertTimestamp[ruleName] = now;
    alertsTriggeredTotal.inc({ rule: ruleName, severity });

    pool.query(
        "INSERT INTO Alerts (RuleName, Severity, Message, EventCount) VALUES (?, ?, ?, ?)",
        [ruleName, severity, message, eventCount],
        (err) => {
            if (err) console.error("Błąd zapisu alertu:", err.message);
        },
    );
};

const recordEvent = (action, result) => {
    recipeEventsTotal.inc({ action, result });

    const now = Date.now();
    eventStream.push({ action, result, timestamp: now });

    while (
        eventStream.length > 0 &&
        now - eventStream[0].timestamp > EVENT_WINDOW_MS
    ) {
        eventStream.shift();
    }

    const recentDeletes = eventStream.filter(
        (e) => e.action === "delete",
    ).length;
    if (recentDeletes >= 3) {
        triggerAlert(
            "MASS_DELETE",
            "critical",
            `Wykryto serię usuwania przepisów (${recentDeletes} prób w ciągu 60s)`,
            recentDeletes,
        );
    }

    const recentValidationErrors = eventStream.filter(
        (e) => e.result === "validation_error",
    ).length;
    if (recentValidationErrors >= 3) {
        triggerAlert(
            "VALIDATION_SPIKE",
            "warning",
            `Przekroczono próg błędów walidacji (${recentValidationErrors} w ciągu 60s)`,
            recentValidationErrors,
        );
    }
};

const normalizeRoute = (rawUrl) => {
    const pathname = (rawUrl || "").split("?")[0];
    if (pathname === "/health" || pathname === "/metrics") return pathname;
    if (pathname === "/" || pathname === "/api" || pathname === "/api/")
        return "/";
    if (pathname === "/api/recipes") return "/api/recipes";
    if (/^\/api\/recipes\/\d+$/.test(pathname)) return "/api/recipes/:id";
    return "/other";
};

const RECIPES_DIR = path.join(__dirname, "recipes");

const isNonEmptyString = (value) =>
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.trim().length <= 255;

const isValidRecipe = (data) =>
    data !== null &&
    typeof data === "object" &&
    isNonEmptyString(data.Title) &&
    isNonEmptyString(data.FileName);

const isValidRecipeFileName = (fileName) => {
    if (typeof fileName !== "string") return false;
    const trimmed = fileName.trim();
    if (!trimmed || trimmed.length > 255) return false;
    if (trimmed.includes("/") || trimmed.includes("\\")) return false;
    const base = path.basename(trimmed);
    return base === trimmed && base.endsWith(".md") && base.length > 3;
};

const isValidRecipePayload = (data) =>
    data != null &&
    typeof data === "object" &&
    isNonEmptyString(data.Title) &&
    isValidRecipeFileName(data.fileName) &&
    typeof data.Content === "string" &&
    data.Content.trim().length > 0;

const PORT = process.env.PORT || 3000;

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
});

const sendJSON = (res, statusCode, data) => {
    res.writeHead(statusCode, {
        "Content-Type": "application/json; charset=utf-8",
    });
    res.end(JSON.stringify(data));
};

const server = http.createServer((req, res) => {
    const endTimer = httpRequestDurationSeconds.startTimer();
    const route = normalizeRoute(req.url);

    res.on("finish", () => {
        if (route === "/metrics") return;
        const labels = {
            method: req.method,
            route,
            status_code: String(res.statusCode),
        };
        httpRequestsTotal.inc(labels);
        endTimer(labels);
    });

    if (req.url === "/metrics" && req.method === "GET") {
        promClient.register
            .metrics()
            .then((metrics) => {
                res.writeHead(200, {
                    "Content-Type": promClient.register.contentType,
                });
                res.end(metrics);
            })
            .catch(() => {
                sendJSON(res, 500, { error: "Błąd generowania metryk" });
            });
        return;
    }

    if (req.url === "/health" && req.method === "GET") {
        pool.query("SELECT 1", (err) => {
            if (err) {
                return sendJSON(res, 503, {
                    status: "error",
                    message: "Brak połączenia z bazą",
                });
            }
            return sendJSON(res, 200, {
                status: "ok",
                message: "Backend łączy się z bazą",
            });
        });
        return;
    }
    if (req.url === "/" || req.url === "/api" || req.url === "/api/") {
        return sendJSON(res, 200, {
            status: "success",
            message: "Backend działa poprawnie!",
            timestamp: new Date().toISOString(),
        });
    }

    const recipeRouteRegex = /^\/api\/recipes\/(\d+)$/;
    if (req.url === "/api/recipes" && req.method === "GET") {
        pool.query("SELECT RecipeID, Title FROM Recipes", (err, results) => {
            if (err) return sendJSON(res, 500, { error: "Błąd bazy danych" });
            return sendJSON(res, 200, results);
        });
        return;
    }

    if (req.url.match(recipeRouteRegex) && req.method === "GET") {
        const id = req.url.match(recipeRouteRegex)[1];
        pool.query(
            "SELECT RecipeID, Title, FileName FROM Recipes WHERE RecipeID = ?",
            [id],
            (err, results) => {
                if (err)
                    return sendJSON(res, 500, { error: "Błąd bazy danych" });

                if (results.length === 0) {
                    return sendJSON(res, 404, {
                        error: "Nie znaleziono przepisu",
                    });
                }

                const recipe = results[0];
                const safeFileName = path.basename(recipe.FileName);
                const filePath = path.join(RECIPES_DIR, safeFileName);

                fs.readFile(filePath, "utf8", (fileErr, content) => {
                    if (fileErr) {
                        return sendJSON(res, 404, {
                            error: "Nie znaleziono pliku przepisu",
                        });
                    }

                    return sendJSON(res, 200, {
                        RecipeID: recipe.RecipeID,
                        Title: recipe.Title,
                        html: md.render(content),
                    });
                });
            },
        );
        return;
    }

    if (req.url === "/api/recipes" && req.method === "POST") {
        let body = "";
        req.on("data", (chunk) => (body += chunk.toString()));
        req.on("end", () => {
            try {
                const data = JSON.parse(body);

                if (!isValidRecipe(data)) {
                    recordEvent("create", "validation_error");
                    return sendJSON(res, 400, {
                        error: "Pola 'Title' i 'FileName' muszą być niepustymi tekstami (max 255 znaków)",
                    });
                }

                const title = data.Title.trim();
                const safeFileName = path.basename(data.FileName.trim());
                const filePath = path.join(RECIPES_DIR, safeFileName);

                fs.writeFile(filePath, data.Content, "utf8", (writeErr) => {
                    if (writeErr) {
                        recordEvent("create", "db_error");
                        return sendJSON(res, 500, {
                            error: "Nie udało się zapisać pliku przepisu",
                        });
                    }

                    pool.query(
                        "INSERT INTO Recipes (Title, FileName) VALUES (?, ?)",
                        [title, safeFileName],
                        (err, result) => {
                            if (err) {
                                fs.unlink(filePath, () => {});
                                recordEvent("create", "db_error");
                                return sendJSON(res, 500, {
                                    error: "Błąd bazy danych",
                                });
                            }

                            recordEvent("create", "success");
                            return sendJSON(res, 201, {
                                message: "Utworzono przepis i plik Markdown",
                                id: result.insertId,
                            });
                        },
                    );
                });
            } catch (e) {
                recordEvent("create", "validation_error");
                return sendJSON(res, 400, {
                    error: "Nieprawidłowy format JSON",
                });
            }
        });
        return;
    }

    if (req.url.match(recipeRouteRegex) && req.method === "DELETE") {
        const id = req.url.match(recipeRouteRegex)[1];

        pool.query(
            "SELECT FileName FROM Recipes WHERE RecipeID = ?",
            [id],
            (selectErr, rows) => {
                if (selectErr) {
                    recordEvent("delete", "error");
                    return sendJSON(res, 500, { error: "Błąd bazy danych" });
                }
                if (rows.length === 0) {
                    recordEvent("delete", "error");
                    return sendJSON(res, 404, {
                        error: "Nie znaleziono przepisu do usunięcia",
                    });
                }

                const safeFileName = path.basename(rows[0].FileName || "");
                const filePath = path.join(RECIPES_DIR, safeFileName);

                pool.query(
                    "DELETE FROM Recipes WHERE RecipeID = ?",
                    [id],
                    (delErr, result) => {
                        if (delErr) {
                            recordEvent("delete", "error");
                            return sendJSON(res, 500, {
                                error: "Błąd bazy danych",
                            });
                        }
                        if (result.affectedRows === 0) {
                            recordEvent("delete", "error");
                            return sendJSON(res, 404, {
                                error: "Nie znaleziono przepisu do usunięcia",
                            });
                        }

                        if (safeFileName.endsWith(".md")) {
                            fs.unlink(filePath, () => {});
                        }

                        recordEvent("delete", "success");
                        return sendJSON(res, 200, {
                            message: "Przepis został usunięty",
                        });
                    },
                );
            },
        );
        return;
    }

    sendJSON(res, 404, {
        status: "error",
        message: "Nie znaleziono ścieżki",
    });
});

server.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});
