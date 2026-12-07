const http = require("http");
const mysql = require("mysql2");
const crypto = require("crypto");

const md = require("markdown-it")();

const promClient = require("prom-client");
promClient.collectDefaultMetrics();

const { createClient } = require("redis");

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
    if (/^\/api\/recipes\/\d+\/history$/.test(pathname))
        return "/api/recipes/:id/history";
    if (pathname === "/api/history") return "/api/history";
    if (pathname === "/api/shopping-list") return "/api/shopping-list";
    if (/^\/api\/shopping-list\/from-recipe\/\d+$/.test(pathname))
        return "/api/shopping-list/from-recipe/:id";
    if (pathname === "/api/shopping-list/items")
        return "/api/shopping-list/items";
    if (/^\/api\/shopping-list\/items\/\d+$/.test(pathname))
        return "/api/shopping-list/items/:id";
    if (/^\/api\/shopping-list\/items\/\d+\/history$/.test(pathname))
        return "/api/shopping-list/items/:id/history";
    return "/other";
};

const RECIPE_CACHE_TTL_SECONDS = 60;
const RECIPES_LIST_CACHE_KEY = "recipes:list";
const recipeDetailCacheKey = (id) => `recipe:detail:${id}`;
const redisClient = createClient({
    socket: {
        host: process.env.REDIS_HOST || "redis",
        port: Number(process.env.REDIS_PORT || 6379),
    },
});

redisClient.on("error", (err) => {
    console.error("Błąd klienta Redis:", err.message);
});

redisClient.connect().catch((err) => {
    console.error("Nie udało się połączyć z Redis:", err.message);
});

const cacheGet = async (key) => {
    if (!redisClient.isReady) return null;
    try {
        const raw = await redisClient.get(key);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
};

const cacheSet = async (key, value, ttlSeconds = RECIPE_CACHE_TTL_SECONDS) => {
    if (!redisClient.isReady) return;
    try {
        await redisClient.set(key, JSON.stringify(value), { EX: ttlSeconds });
    } catch {}
};

const cacheDel = async (...keys) => {
    if (!redisClient.isReady || keys.length === 0) return;
    try {
        await redisClient.del(keys);
    } catch {}
};

const isNonEmptyString = (value) =>
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.trim().length <= 255;

const parseRecipeIngredients = (rawIngredients) => {
    if (rawIngredients === undefined) return { valid: true, items: [] };
    if (!Array.isArray(rawIngredients)) return { valid: false, items: [] };

    const merged = new Map();

    for (const item of rawIngredients) {
        if (!item || typeof item !== "object") {
            return { valid: false, items: [] };
        }
        const name = typeof item.Name === "string" ? item.Name.trim() : "";
        const unit =
            typeof item.Unit === "string" && item.Unit.trim().length > 0
                ? item.Unit.trim().slice(0, 50)
                : null;
        const qty = Number(String(item.Quantity ?? "").replace(",", "."));

        if (!name || name.length > 100 || Number.isNaN(qty) || qty <= 0) {
            return { valid: false, items: [] };
        }

        const key = name.toLowerCase();
        if (merged.has(key)) {
            const existing = merged.get(key);
            existing.Quantity += qty;
            if (!existing.Unit && unit) existing.Unit = unit;
        } else {
            merged.set(key, { Name: name, Quantity: qty, Unit: unit });
        }
    }

    return { valid: true, items: Array.from(merged.values()) };
};

const isValidRecipe = (data) =>
    data !== null &&
    typeof data === "object" &&
    isNonEmptyString(data.Title) &&
    typeof data.Content === "string" &&
    data.Content.trim().length > 0;

const escapeHtml = (str) =>
    String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

const formatQuantity = (qty) => {
    const num = Number(qty);
    if (Number.isNaN(num)) return "";
    return Number.isInteger(num) ? String(num) : String(num).replace(".", ",");
};

const parseCookies = (req) => {
    const header = req.headers.cookie || "";
    return Object.fromEntries(
        header
            .split(";")
            .map((part) => part.trim())
            .filter(Boolean)
            .map((part) => {
                const idx = part.indexOf("=");
                if (idx === -1) return [part, ""];
                return [
                    part.slice(0, idx).trim(),
                    decodeURIComponent(part.slice(idx + 1).trim()),
                ];
            }),
    );
};

const ensureSessionKey = (req, res) => {
    if (req._sessionKey) return req._sessionKey;
    const cookies = parseCookies(req);
    let sessionKey = cookies.shopping_list_key;
    const isValidKey =
        typeof sessionKey === "string" &&
        /^[a-zA-Z0-9_-]{8,64}$/.test(sessionKey);

    if (!isValidKey) {
        sessionKey = crypto.randomUUID();
        res.setHeader(
            "Set-Cookie",
            `shopping_list_key=${encodeURIComponent(sessionKey)}; Path=/; Max-Age=2592000; SameSite=Lax`,
        );
    }
    req._sessionKey = sessionKey;
    return sessionKey;
};

const getOrCreateShoppingList = (req, res, callback) => {
    const sessionKey = ensureSessionKey(req, res);

    pool.query(
        "SELECT ShoppingListID, Name, SessionKey FROM ShoppingLists WHERE SessionKey = ?",
        [sessionKey],
        (err, rows) => {
            if (err) return callback(err);
            if (rows.length > 0) return callback(null, rows[0]);

            pool.query(
                "INSERT INTO ShoppingLists (SessionKey, Name) VALUES (?, 'Moja lista zakupów')",
                [sessionKey],
                (insErr, result) => {
                    if (insErr) return callback(insErr);
                    return callback(null, {
                        ShoppingListID: result.insertId,
                        Name: "Moja lista zakupów",
                        SessionKey: sessionKey,
                    });
                },
            );
        },
    );
};

const readJsonBody = (req, callback) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk.toString()));
    req.on("end", () => {
        try {
            callback(null, JSON.parse(body));
        } catch (e) {
            callback(e);
        }
    });
};

const saveRecipeIngredients = (recipeId, ingredients, callback) => {
    if (!ingredients || ingredients.length === 0) {
        return callback(null);
    }

    let index = 0;
    const next = () => {
        if (index >= ingredients.length) return callback(null);
        const item = ingredients[index];
        index += 1;

        pool.query(
            "INSERT IGNORE INTO Ingredients (Name) VALUES (?)",
            [item.Name],
            (insIngErr) => {
                if (insIngErr) return callback(insIngErr);

                pool.query(
                    "SELECT IngredientID FROM Ingredients WHERE Name = ?",
                    [item.Name],
                    (selErr, rows) => {
                        if (selErr || rows.length === 0) {
                            return callback(
                                selErr || new Error("Brak składnika"),
                            );
                        }

                        pool.query(
                            "INSERT INTO RecipeIngredients (RecipeID, IngredientID, Quantity, Unit) VALUES (?, ?, ?, ?)",
                            [
                                recipeId,
                                rows[0].IngredientID,
                                item.Quantity,
                                item.Unit,
                            ],
                            (relErr) => {
                                if (relErr) return callback(relErr);
                                next();
                            },
                        );
                    },
                );
            },
        );
    };

    next();
};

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

const getActor = (req, res) => {
    const sessionKey = ensureSessionKey(req, res);
    const rawIp =
        (typeof req.headers["x-real-ip"] === "string" &&
            req.headers["x-real-ip"].trim()) ||
        (typeof req.headers["x-forwarded-for"] === "string" &&
            req.headers["x-forwarded-for"].split(",")[0].trim()) ||
        req.socket?.remoteAddress ||
        "";
    const ipSuffix = rawIp ? ` (${rawIp})` : "";
    return `session:${sessionKey.slice(0, 16)}${ipSuffix}`.slice(0, 100);
};

const recordHistory = (
    entityType,
    entityId,
    action,
    changedBy,
    oldData,
    newData,
    callback = () => {},
) => {
    pool.query(
        "INSERT INTO RecordHistory (EntityType, EntityID, Action, ChangedBy, OldData, NewData) VALUES (?, ?, ?, ?, ?, ?)",
        [
            entityType,
            String(entityId),
            action,
            changedBy || "system",
            oldData ? JSON.stringify(oldData) : null,
            newData ? JSON.stringify(newData) : null,
        ],
        (err) => {
            if (err) console.error("Błąd zapisu historii:", err.message);
            callback(err);
        },
    );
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
        cacheGet(RECIPES_LIST_CACHE_KEY).then((cached) => {
            if (cached) {
                return sendJSON(res, 200, cached);
            }

            pool.query(
                "SELECT RecipeID, Title FROM Recipes",
                (err, results) => {
                    if (err)
                        return sendJSON(res, 500, {
                            error: "Błąd bazy danych",
                        });
                    cacheSet(RECIPES_LIST_CACHE_KEY, results);
                    return sendJSON(res, 200, results);
                },
            );
        });
        return;
    }

    if (req.url.match(recipeRouteRegex) && req.method === "GET") {
        const id = req.url.match(recipeRouteRegex)[1];
        const detailKey = recipeDetailCacheKey(id);

        cacheGet(detailKey).then((cachedRecipe) => {
            if (cachedRecipe) {
                return sendJSON(res, 200, cachedRecipe);
            }

            pool.query(
                "SELECT RecipeID, Title, Content FROM Recipes WHERE RecipeID = ?",
                [id],
                (err, results) => {
                    if (err)
                        return sendJSON(res, 500, {
                            error: "Błąd bazy danych",
                        });

                    if (results.length === 0) {
                        return sendJSON(res, 404, {
                            error: "Nie znaleziono przepisu",
                        });
                    }

                    const recipe = results[0];

                    pool.query(
                        `SELECT i.Name, ri.Quantity, ri.Unit
                         FROM RecipeIngredients ri
                         JOIN Ingredients i ON ri.IngredientID = i.IngredientID
                         WHERE ri.RecipeID = ?
                         ORDER BY i.Name ASC`,
                        [id],
                        (ingErr, ingredients) => {
                            if (ingErr) {
                                return sendJSON(res, 500, {
                                    error: "Błąd bazy danych",
                                });
                            }

                            const ingredientsHtml =
                                ingredients.length > 0
                                    ? `<h2>Składniki</h2><ul>${ingredients
                                          .map((ing) => {
                                              const qtyText = formatQuantity(
                                                  ing.Quantity,
                                              );
                                              const unitPart = ing.Unit
                                                  ? ` ${ing.Unit}`
                                                  : "";
                                              const amount = qtyText
                                                  ? `<strong>${escapeHtml(qtyText)}${escapeHtml(unitPart)}</strong> — `
                                                  : "";
                                              return `<li>${amount}${escapeHtml(ing.Name)}</li>`;
                                          })
                                          .join("")}</ul>`
                                    : "<p><em>Brak przypisanych składników w bazie.</em></p>";
                            const payload = {
                                RecipeID: recipe.RecipeID,
                                Title: recipe.Title,
                                html: `${ingredientsHtml}${md.render(recipe.Content || "")}`,
                            };

                            cacheSet(detailKey, payload);
                            return sendJSON(res, 200, payload);
                        },
                    );
                },
            );
        });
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
                        error: "Pola 'Title' (max 255 znaków) i 'Content' muszą być niepustymi tekstami",
                    });
                }

                const parsedIngredients = parseRecipeIngredients(
                    data.Ingredients,
                );
                if (!parsedIngredients.valid) {
                    recordEvent("create", "validation_error");
                    return sendJSON(res, 400, {
                        error: "Każdy składnik musi mieć nazwę oraz ilość większą od 0",
                    });
                }

                const title = data.Title.trim();
                const contentToWrite = data.Content.trim();
                pool.query(
                    "INSERT INTO Recipes (Title, Content) VALUES (?, ?)",
                    [title, contentToWrite],
                    (err, result) => {
                        if (err) {
                            if (err.code === "ER_DUP_ENTRY") {
                                recordEvent("create", "validation_error");
                                return sendJSON(res, 409, {
                                    error: "Przepis o podanym tytule już istnieje",
                                });
                            }
                            recordEvent("create", "db_error");
                            return sendJSON(res, 500, {
                                error: "Błąd bazy danych",
                            });
                        }

                        const recipeId = result.insertId;
                        saveRecipeIngredients(
                            recipeId,
                            parsedIngredients.items,
                            (ingErr) => {
                                if (ingErr) {
                                    pool.query(
                                        "DELETE FROM Recipes WHERE RecipeID = ?",
                                        [recipeId],
                                        () => {},
                                    );
                                    recordEvent("create", "db_error");
                                    return sendJSON(res, 500, {
                                        error: "Nie udało się zapisać składników przepisu",
                                    });
                                }
                                cacheDel(RECIPES_LIST_CACHE_KEY);
                                recordEvent("create", "success");
                                return recordHistory(
                                    "Recipe",
                                    recipeId,
                                    "INSERT",
                                    getActor(req, res),
                                    null,
                                    {
                                        Title: title,
                                        Content: contentToWrite,
                                        Ingredients: parsedIngredients.items,
                                    },
                                    () =>
                                        sendJSON(res, 201, {
                                            message:
                                                "Utworzono przepis wraz ze składnikami",
                                            id: recipeId,
                                        }),
                                );
                            },
                        );
                    },
                );
            } catch (e) {
                recordEvent("create", "validation_error");
                return sendJSON(res, 400, {
                    error: "Nieprawidłowy format JSON",
                });
            }
        });
        return;
    }
    if (req.url === "/api/history" && req.method === "GET") {
        pool.query(
            `SELECT HistoryID, EntityType, EntityID, Action, ChangedBy, ChangedAt, OldData, NewData
             FROM RecordHistory
             ORDER BY ChangedAt DESC, HistoryID DESC
             LIMIT 100`,
            (err, rows) => {
                if (err) {
                    return sendJSON(res, 500, { error: "Błąd bazy danych" });
                }
                return sendJSON(res, 200, rows);
            },
        );
        return;
    }

    const shoppingItemHistoryRegex =
        /^\/api\/shopping-list\/items\/(\d+)\/history$/;
    if (req.url.match(shoppingItemHistoryRegex) && req.method === "GET") {
        const itemId = req.url.match(shoppingItemHistoryRegex)[1];
        pool.query(
            `SELECT HistoryID, EntityType, EntityID, Action, ChangedBy, ChangedAt, OldData, NewData
             FROM RecordHistory
             WHERE EntityType = 'ShoppingListItem' AND EntityID = ?
             ORDER BY ChangedAt DESC, HistoryID DESC`,
            [itemId],
            (err, rows) => {
                if (err) {
                    return sendJSON(res, 500, { error: "Błąd bazy danych" });
                }
                return sendJSON(res, 200, rows);
            },
        );
        return;
    }
    const recipeHistoryRegex = /^\/api\/recipes\/(\d+)\/history$/;
    if (req.url.match(recipeHistoryRegex) && req.method === "GET") {
        const id = req.url.match(recipeHistoryRegex)[1];
        pool.query(
            `SELECT HistoryID, EntityType, EntityID, Action, ChangedBy, ChangedAt, OldData, NewData
             FROM RecordHistory
             WHERE EntityType = 'Recipe' AND EntityID = ?
             ORDER BY ChangedAt DESC, HistoryID DESC`,
            [id],
            (err, rows) => {
                if (err) {
                    return sendJSON(res, 500, { error: "Błąd bazy danych" });
                }
                return sendJSON(res, 200, rows);
            },
        );
        return;
    }

    if (req.url.match(recipeRouteRegex) && req.method === "PUT") {
        const id = req.url.match(recipeRouteRegex)[1];
        readJsonBody(req, (parseErr, data) => {
            if (parseErr || !isValidRecipe(data)) {
                recordEvent("update", "validation_error");
                return sendJSON(res, 400, {
                    error: "Pola 'Title' (max 255 znaków) i 'Content' muszą być niepustymi tekstami",
                });
            }

            pool.query(
                "SELECT RecipeID, Title, Content FROM Recipes WHERE RecipeID = ?",
                [id],
                (selErr, rows) => {
                    if (selErr) {
                        return sendJSON(res, 500, {
                            error: "Błąd bazy danych",
                        });
                    }
                    if (rows.length === 0) {
                        return sendJSON(res, 404, {
                            error: "Nie znaleziono przepisu",
                        });
                    }

                    const oldRecipe = rows[0];
                    const title = data.Title.trim();
                    const content = data.Content.trim();

                    pool.query(
                        "UPDATE Recipes SET Title = ?, Content = ? WHERE RecipeID = ?",
                        [title, content, id],
                        (updErr) => {
                            if (updErr) {
                                if (updErr.code === "ER_DUP_ENTRY") {
                                    return sendJSON(res, 409, {
                                        error: "Przepis o podanym tytule już istnieje",
                                    });
                                }
                                return sendJSON(res, 500, {
                                    error: "Błąd bazy danych",
                                });
                            }

                            cacheDel(
                                RECIPES_LIST_CACHE_KEY,
                                recipeDetailCacheKey(id),
                            );
                            recordEvent("update", "success");
                            return recordHistory(
                                "Recipe",
                                id,
                                "UPDATE",
                                getActor(req, res),
                                {
                                    Title: oldRecipe.Title,
                                    Content: oldRecipe.Content,
                                },
                                { Title: title, Content: content },
                                () =>
                                    sendJSON(res, 200, {
                                        message: "Zaktualizowano przepis",
                                        id: Number(id),
                                    }),
                            );
                        },
                    );
                },
            );
        });
        return;
    }

    if (req.url.match(recipeRouteRegex) && req.method === "DELETE") {
        const id = req.url.match(recipeRouteRegex)[1];

        pool.query(
            "SELECT RecipeID, Title, Content FROM Recipes WHERE RecipeID = ?",
            [id],
            (selErr, rows) => {
                if (selErr) {
                    recordEvent("delete", "error");
                    return sendJSON(res, 500, {
                        error: "Błąd bazy danych",
                    });
                }
                if (rows.length === 0) {
                    recordEvent("delete", "error");
                    return sendJSON(res, 404, {
                        error: "Nie znaleziono przepisu do usunięcia",
                    });
                }

                const deletedRecipe = rows[0];
                pool.query(
                    "DELETE FROM Recipes WHERE RecipeID = ?",
                    [id],
                    (delErr) => {
                        if (delErr) {
                            recordEvent("delete", "error");
                            return sendJSON(res, 500, {
                                error: "Błąd bazy danych",
                            });
                        }

                        cacheDel(
                            RECIPES_LIST_CACHE_KEY,
                            recipeDetailCacheKey(id),
                        );
                        recordEvent("delete", "success");
                        return recordHistory(
                            "Recipe",
                            id,
                            "DELETE",
                            getActor(req, res),
                            {
                                Title: deletedRecipe.Title,
                                Content: deletedRecipe.Content,
                            },
                            null,
                            () =>
                                sendJSON(res, 200, {
                                    message: "Przepis został usunięty",
                                }),
                        );
                    },
                );
            },
        );
        return;
    }

    const fromRecipeRegex = /^\/api\/shopping-list\/from-recipe\/(\d+)$/;
    const listItemRegex = /^\/api\/shopping-list\/items\/(\d+)$/;

    if (req.url === "/api/shopping-list" && req.method === "GET") {
        getOrCreateShoppingList(req, res, (listErr, list) => {
            if (listErr) {
                return sendJSON(res, 500, {
                    error: "Błąd pobierania listy zakupów",
                });
            }

            pool.query(
                `SELECT sli.ItemID, sli.IngredientID, i.Name, sli.Quantity, sli.Unit, sli.IsChecked
                 FROM ShoppingListItems sli
                 JOIN Ingredients i ON sli.IngredientID = i.IngredientID
                 WHERE sli.ShoppingListID = ?
                 ORDER BY sli.IsChecked ASC, i.Name ASC`,
                [list.ShoppingListID],
                (err, items) => {
                    if (err) {
                        return sendJSON(res, 500, {
                            error: "Błąd bazy danych",
                        });
                    }
                    return sendJSON(res, 200, {
                        ShoppingListID: list.ShoppingListID,
                        Name: list.Name,
                        items,
                    });
                },
            );
        });
        return;
    }

    if (req.url.match(fromRecipeRegex) && req.method === "POST") {
        const recipeId = req.url.match(fromRecipeRegex)[1];
        const actor = getActor(req, res);
        getOrCreateShoppingList(req, res, (listErr, list) => {
            if (listErr) {
                return sendJSON(res, 500, {
                    error: "Błąd pobierania listy zakupów",
                });
            }

            pool.query(
                `SELECT ri.IngredientID, i.Name, ri.Quantity, ri.Unit
                 FROM RecipeIngredients ri
                 JOIN Ingredients i ON ri.IngredientID = i.IngredientID
                 WHERE ri.RecipeID = ?`,
                [recipeId],
                (ingErr, rows) => {
                    if (ingErr) {
                        return sendJSON(res, 500, {
                            error: "Błąd bazy danych",
                        });
                    }
                    if (rows.length === 0) {
                        return sendJSON(res, 404, {
                            error: "Przepis nie istnieje lub nie ma składników w bazie",
                        });
                    }

                    let pending = rows.length;
                    let responded = false;

                    rows.forEach((item) => {
                        pool.query(
                            `SELECT ItemID, Quantity, IsChecked FROM ShoppingListItems
                             WHERE ShoppingListID = ? AND IngredientID = ? AND COALESCE(Unit, '') = COALESCE(?, '')`,
                            [list.ShoppingListID, item.IngredientID, item.Unit],
                            (findErr, existing) => {
                                if (responded) return;
                                if (findErr) {
                                    responded = true;
                                    return sendJSON(res, 500, {
                                        error: "Błąd bazy danych",
                                    });
                                }

                                const onDone = (opErr) => {
                                    if (responded) return;
                                    if (opErr) {
                                        responded = true;
                                        return sendJSON(res, 500, {
                                            error: "Błąd zapisu na listę",
                                        });
                                    }
                                    pending -= 1;
                                    if (pending === 0) {
                                        responded = true;
                                        return sendJSON(res, 200, {
                                            message:
                                                "Dodano składniki przepisu do listy zakupów",
                                            addedCount: rows.length,
                                        });
                                    }
                                };

                                if (existing.length > 0) {
                                    const prev = existing[0];
                                    const newQty =
                                        Number(prev.Quantity || 0) +
                                        Number(item.Quantity);
                                    pool.query(
                                        "UPDATE ShoppingListItems SET Quantity = ? WHERE ItemID = ?",
                                        [newQty, prev.ItemID],
                                        (updErr) => {
                                            if (updErr) return onDone(updErr);
                                            recordHistory(
                                                "ShoppingListItem",
                                                prev.ItemID,
                                                "UPDATE",
                                                actor,
                                                {
                                                    Name: item.Name,
                                                    Quantity: Number(
                                                        prev.Quantity,
                                                    ),
                                                    Unit: item.Unit,
                                                    IsChecked: Boolean(
                                                        prev.IsChecked,
                                                    ),
                                                },
                                                {
                                                    Name: item.Name,
                                                    Quantity: newQty,
                                                    Unit: item.Unit,
                                                    IsChecked: Boolean(
                                                        prev.IsChecked,
                                                    ),
                                                },
                                                onDone,
                                            );
                                        },
                                    );
                                } else {
                                    pool.query(
                                        "INSERT INTO ShoppingListItems (ShoppingListID, IngredientID, Quantity, Unit, IsChecked) VALUES (?, ?, ?, ?, FALSE)",
                                        [
                                            list.ShoppingListID,
                                            item.IngredientID,
                                            item.Quantity,
                                            item.Unit,
                                        ],
                                        (insErr, insRes) => {
                                            if (insErr) return onDone(insErr);
                                            recordHistory(
                                                "ShoppingListItem",
                                                insRes.insertId,
                                                "INSERT",
                                                actor,
                                                null,
                                                {
                                                    Name: item.Name,
                                                    Quantity: Number(
                                                        item.Quantity,
                                                    ),
                                                    Unit: item.Unit,
                                                    IsChecked: false,
                                                },
                                                onDone,
                                            );
                                        },
                                    );
                                }
                            },
                        );
                    });
                },
            );
        });
        return;
    }

    if (req.url === "/api/shopping-list/items" && req.method === "POST") {
        const actor = getActor(req, res);
        readJsonBody(req, (parseErr, data) => {
            if (parseErr || !data || typeof data !== "object") {
                return sendJSON(res, 400, {
                    error: "Nieprawidłowy format JSON",
                });
            }

            const name = typeof data.Name === "string" ? data.Name.trim() : "";
            const unit =
                typeof data.Unit === "string" && data.Unit.trim().length > 0
                    ? data.Unit.trim().slice(0, 50)
                    : null;
            const rawQty =
                data.Quantity === undefined ||
                data.Quantity === null ||
                data.Quantity === ""
                    ? 1
                    : Number(String(data.Quantity).replace(",", "."));

            if (
                !name ||
                name.length > 100 ||
                Number.isNaN(rawQty) ||
                rawQty <= 0
            ) {
                return sendJSON(res, 400, {
                    error: "Podaj poprawną nazwę produktu oraz ilość większą od 0",
                });
            }

            getOrCreateShoppingList(req, res, (listErr, list) => {
                if (listErr) {
                    return sendJSON(res, 500, {
                        error: "Błąd pobierania listy zakupów",
                    });
                }

                pool.query(
                    "INSERT IGNORE INTO Ingredients (Name) VALUES (?)",
                    [name],
                    (insIngErr) => {
                        if (insIngErr) {
                            return sendJSON(res, 500, {
                                error: "Błąd bazy danych",
                            });
                        }

                        pool.query(
                            "SELECT IngredientID FROM Ingredients WHERE Name = ?",
                            [name],
                            (selIngErr, ingRows) => {
                                if (selIngErr || ingRows.length === 0) {
                                    return sendJSON(res, 500, {
                                        error: "Błąd pobierania składnika",
                                    });
                                }

                                const ingredientId = ingRows[0].IngredientID;
                                pool.query(
                                    `SELECT ItemID, Quantity, IsChecked FROM ShoppingListItems
                                     WHERE ShoppingListID = ? AND IngredientID = ? AND COALESCE(Unit, '') = COALESCE(?, '')`,
                                    [list.ShoppingListID, ingredientId, unit],
                                    (findErr, existing) => {
                                        if (findErr) {
                                            return sendJSON(res, 500, {
                                                error: "Błąd bazy danych",
                                            });
                                        }

                                        if (existing.length > 0) {
                                            const prev = existing[0];
                                            const newQty =
                                                Number(prev.Quantity || 0) +
                                                rawQty;
                                            pool.query(
                                                "UPDATE ShoppingListItems SET Quantity = ?, IsChecked = FALSE WHERE ItemID = ?",
                                                [newQty, prev.ItemID],
                                                (updErr) => {
                                                    if (updErr) {
                                                        return sendJSON(
                                                            res,
                                                            500,
                                                            {
                                                                error: "Błąd aktualizacji listy",
                                                            },
                                                        );
                                                    }
                                                    return recordHistory(
                                                        "ShoppingListItem",
                                                        prev.ItemID,
                                                        "UPDATE",
                                                        actor,
                                                        {
                                                            Name: name,
                                                            Quantity: Number(
                                                                prev.Quantity,
                                                            ),
                                                            Unit: unit,
                                                            IsChecked: Boolean(
                                                                prev.IsChecked,
                                                            ),
                                                        },
                                                        {
                                                            Name: name,
                                                            Quantity: newQty,
                                                            Unit: unit,
                                                            IsChecked: false,
                                                        },
                                                        () =>
                                                            sendJSON(res, 201, {
                                                                message:
                                                                    "Zaktualizowano produkt na liście",
                                                                id: prev.ItemID,
                                                            }),
                                                    );
                                                },
                                            );
                                        } else {
                                            pool.query(
                                                "INSERT INTO ShoppingListItems (ShoppingListID, IngredientID, Quantity, Unit, IsChecked) VALUES (?, ?, ?, ?, FALSE)",
                                                [
                                                    list.ShoppingListID,
                                                    ingredientId,
                                                    rawQty,
                                                    unit,
                                                ],
                                                (addErr, insRes) => {
                                                    if (addErr) {
                                                        return sendJSON(
                                                            res,
                                                            500,
                                                            {
                                                                error: "Błąd dodawania do listy",
                                                            },
                                                        );
                                                    }
                                                    return recordHistory(
                                                        "ShoppingListItem",
                                                        insRes.insertId,
                                                        "INSERT",
                                                        actor,
                                                        null,
                                                        {
                                                            Name: name,
                                                            Quantity: rawQty,
                                                            Unit: unit,
                                                            IsChecked: false,
                                                        },
                                                        () =>
                                                            sendJSON(res, 201, {
                                                                message:
                                                                    "Dodano produkt do listy zakupów",
                                                                id: insRes.insertId,
                                                            }),
                                                    );
                                                },
                                            );
                                        }
                                    },
                                );
                            },
                        );
                    },
                );
            });
        });
        return;
    }

    if (req.url.match(listItemRegex) && req.method === "PATCH") {
        const itemId = req.url.match(listItemRegex)[1];
        const actor = getActor(req, res);
        readJsonBody(req, (parseErr, data) => {
            if (parseErr || !data || typeof data !== "object") {
                return sendJSON(res, 400, {
                    error: "Nieprawidłowy format JSON",
                });
            }

            if (typeof data.IsChecked !== "boolean") {
                return sendJSON(res, 400, {
                    error: "Pole 'IsChecked' musi być wartością logiczną",
                });
            }

            getOrCreateShoppingList(req, res, (listErr, list) => {
                if (listErr) {
                    return sendJSON(res, 500, {
                        error: "Błąd pobierania listy zakupów",
                    });
                }

                pool.query(
                    `SELECT sli.ItemID, i.Name, sli.Quantity, sli.Unit, sli.IsChecked
                     FROM ShoppingListItems sli
                     JOIN Ingredients i ON sli.IngredientID = i.IngredientID
                     WHERE sli.ItemID = ? AND sli.ShoppingListID = ?`,
                    [itemId, list.ShoppingListID],
                    (selErr, rows) => {
                        if (selErr) {
                            return sendJSON(res, 500, {
                                error: "Błąd bazy danych",
                            });
                        }
                        if (rows.length === 0) {
                            return sendJSON(res, 404, {
                                error: "Nie znaleziono pozycji na liście",
                            });
                        }

                        const prev = rows[0];
                        pool.query(
                            "UPDATE ShoppingListItems SET IsChecked = ? WHERE ItemID = ? AND ShoppingListID = ?",
                            [
                                data.IsChecked ? 1 : 0,
                                itemId,
                                list.ShoppingListID,
                            ],
                            (err) => {
                                if (err) {
                                    return sendJSON(res, 500, {
                                        error: "Błąd bazy danych",
                                    });
                                }
                                return recordHistory(
                                    "ShoppingListItem",
                                    itemId,
                                    "UPDATE",
                                    actor,
                                    {
                                        Name: prev.Name,
                                        Quantity: Number(prev.Quantity),
                                        Unit: prev.Unit,
                                        IsChecked: Boolean(prev.IsChecked),
                                    },
                                    {
                                        Name: prev.Name,
                                        Quantity: Number(prev.Quantity),
                                        Unit: prev.Unit,
                                        IsChecked: data.IsChecked,
                                    },
                                    () =>
                                        sendJSON(res, 200, {
                                            message: "Zaktualizowano pozycję",
                                        }),
                                );
                            },
                        );
                    },
                );
            });
        });
        return;
    }

    if (req.url.match(listItemRegex) && req.method === "DELETE") {
        const itemId = req.url.match(listItemRegex)[1];
        const actor = getActor(req, res);
        getOrCreateShoppingList(req, res, (listErr, list) => {
            if (listErr) {
                return sendJSON(res, 500, {
                    error: "Błąd pobierania listy zakupów",
                });
            }

            pool.query(
                `SELECT sli.ItemID, i.Name, sli.Quantity, sli.Unit, sli.IsChecked
                 FROM ShoppingListItems sli
                 JOIN Ingredients i ON sli.IngredientID = i.IngredientID
                 WHERE sli.ItemID = ? AND sli.ShoppingListID = ?`,
                [itemId, list.ShoppingListID],
                (selErr, rows) => {
                    if (selErr) {
                        return sendJSON(res, 500, {
                            error: "Błąd bazy danych",
                        });
                    }
                    if (rows.length === 0) {
                        return sendJSON(res, 404, {
                            error: "Nie znaleziono pozycji na liście",
                        });
                    }

                    const prev = rows[0];
                    pool.query(
                        "DELETE FROM ShoppingListItems WHERE ItemID = ? AND ShoppingListID = ?",
                        [itemId, list.ShoppingListID],
                        (err) => {
                            if (err) {
                                return sendJSON(res, 500, {
                                    error: "Błąd bazy danych",
                                });
                            }
                            return recordHistory(
                                "ShoppingListItem",
                                itemId,
                                "DELETE",
                                actor,
                                {
                                    Name: prev.Name,
                                    Quantity: Number(prev.Quantity),
                                    Unit: prev.Unit,
                                    IsChecked: Boolean(prev.IsChecked),
                                },
                                null,
                                () =>
                                    sendJSON(res, 200, {
                                        message: "Usunięto pozycję z listy",
                                    }),
                            );
                        },
                    );
                },
            );
        });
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
