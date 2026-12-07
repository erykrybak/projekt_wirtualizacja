let currentRecipeId = null;
let shoppingItemsCache = [];
let pendingMoveTimers = new Map();

const COMMON_UNITS = [
    { value: "g", label: "g" },
    { value: "kg", label: "kg" },
    { value: "ml", label: "ml" },
    { value: "l", label: "l" },
    { value: "szt", label: "szt" },
    { value: "łyżka", label: "łyżka" },
    { value: "łyżeczka", label: "łyżeczka" },
    { value: "szklanka", label: "szklanka" },
    { value: "szczypta", label: "szczypta" },
    { value: "ząbek", label: "ząbek" },
    { value: "opak.", label: "opak." },
];

function createUnitSelect(selectedValue = "g") {
    const wrapper = document.createElement("div");
    wrapper.className = "unit-control";

    const select = document.createElement("select");
    select.className = "unit-select";

    const knownValues = COMMON_UNITS.map((u) => u.value);
    COMMON_UNITS.forEach((u) => {
        const opt = document.createElement("option");
        opt.value = u.value;
        opt.textContent = u.label;
        select.appendChild(opt);
    });

    const customOpt = document.createElement("option");
    customOpt.value = "__custom__";
    customOpt.textContent = "Inna...";
    select.appendChild(customOpt);

    const customInput = document.createElement("input");
    customInput.type = "text";
    customInput.className = "unit-custom-input hidden";
    customInput.placeholder = "Jednostka";

    const syncCustomVisibility = () => {
        const isCustom = select.value === "__custom__";
        customInput.classList.toggle("hidden", !isCustom);
        if (!isCustom) customInput.value = "";
    };

    select.addEventListener("change", syncCustomVisibility);

    if (selectedValue && knownValues.includes(selectedValue)) {
        select.value = selectedValue;
    } else if (selectedValue) {
        select.value = "__custom__";
        customInput.value = selectedValue;
    } else {
        select.value = "g";
    }
    syncCustomVisibility();

    wrapper.appendChild(select);
    wrapper.appendChild(customInput);

    return {
        wrapper,
        getValue: () =>
            select.value === "__custom__"
                ? customInput.value.trim()
                : select.value,
        reset: (val = "g") => {
            if (knownValues.includes(val)) {
                select.value = val;
                customInput.value = "";
            } else {
                select.value = "__custom__";
                customInput.value = val;
            }
            syncCustomVisibility();
        },
    };
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function formatQty(qty) {
    if (qty === null || qty === undefined || qty === "") return "";
    const num = Number(qty);
    if (Number.isNaN(num)) return "";
    return Number.isInteger(num) ? String(num) : String(num).replace(".", ",");
}

function addIngredientRow(name = "", quantity = "", unit = "g") {
    const container = document.getElementById("recipe-ingredients-container");
    const row = document.createElement("div");
    row.className = "ingredient-row";

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.className = "ing-name";
    nameInput.placeholder = "Składnik (np. Jajka)";
    nameInput.value = name;
    nameInput.required = true;

    const qtyInput = document.createElement("input");
    qtyInput.type = "number";
    qtyInput.step = "0.01";
    qtyInput.min = "0.01";
    qtyInput.className = "ing-qty";
    qtyInput.placeholder = "Ilość";
    qtyInput.value = quantity;
    qtyInput.required = true;

    const unitControl = createUnitSelect(unit);

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "remove-item-btn";
    removeBtn.textContent = "Usuń";
    removeBtn.addEventListener("click", () => {
        if (container.children.length > 1) {
            row.remove();
        } else {
            nameInput.value = "";
            qtyInput.value = "";
            unitControl.reset("g");
        }
    });

    row.appendChild(nameInput);
    row.appendChild(qtyInput);
    row.appendChild(unitControl.wrapper);
    row.appendChild(removeBtn);
    row._getUnit = unitControl.getValue;
    container.appendChild(row);
}

function resetRecipeIngredientsBuilder() {
    const container = document.getElementById("recipe-ingredients-container");
    container.innerHTML = "";
    addIngredientRow("", "", "g");
}

function showView(viewId) {
    document
        .querySelectorAll(".view")
        .forEach((el) => el.classList.remove("active"));
    document.getElementById(viewId).classList.add("active");

    document
        .getElementById("btn-recipes")
        .classList.toggle("active", viewId === "recipes-view");
    document
        .getElementById("btn-shopping-list")
        .classList.toggle("active", viewId === "shopping-list-view");
    document
        .getElementById("btn-add")
        .classList.toggle("active", viewId === "add-recipe-view");
    document
        .getElementById("btn-history")
        .classList.toggle("active", viewId === "history-view");

    if (viewId === "recipes-view") {
        loadRecipes();
    } else if (viewId === "shopping-list-view") {
        loadShoppingList();
    } else if (viewId === "history-view") {
        loadAllHistory();
    }
}

function setMessage(elementId, text, type) {
    const msg = document.getElementById(elementId);
    msg.textContent = text;
    msg.className = type ? `message ${type}` : "message";
}

function deleteCurrentRecipe() {
    if (!currentRecipeId) return;

    const title =
        document.getElementById("detail-title").textContent || "ten przepis";
    if (!confirm(`Czy na pewno chcesz usunąć przepis „${title}"?`)) {
        return;
    }
    fetch(`/api/recipes/${encodeURIComponent(currentRecipeId)}`, {
        method: "DELETE",
    })
        .then(async (res) => {
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || "Nie udało się usunąć przepisu");
            }
            currentRecipeId = null;
            showView("recipes-view");
        })
        .catch((err) => {
            alert(err.message);
        });
}

function addCurrentRecipeToShoppingList() {
    if (!currentRecipeId) return;

    fetch(
        `/api/shopping-list/from-recipe/${encodeURIComponent(currentRecipeId)}`,
        {
            method: "POST",
        },
    )
        .then(async (res) => {
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(
                    data.error || "Nie udało się dodać składników do listy",
                );
            }
            setMessage(
                "detail-feedback",
                data.message || "Dodano składniki do listy zakupów",
                "ok",
            );
        })
        .catch((err) => {
            setMessage("detail-feedback", err.message, "error");
        });
}

function renderHistoryEntries(containerEl, entries, emptyMessage) {
    if (!Array.isArray(entries) || entries.length === 0) {
        containerEl.innerHTML = `<li class="shopping-empty">${escapeHtml(emptyMessage)}</li>`;
        return;
    }

    const actionLabels = {
        INSERT: "Dodano",
        UPDATE: "Zmieniono",
        DELETE: "Usunięto",
    };

    const entityLabels = {
        Recipe: "Przepis",
        ShoppingListItem: "Lista zakupów",
    };

    containerEl.innerHTML = entries
        .map((h) => {
            const label = actionLabels[h.Action] || h.Action;
            const entity = entityLabels[h.EntityType] || h.EntityType;
            const dateStr = new Date(h.ChangedAt).toLocaleString("pl-PL");
            const oldName = h.OldData && (h.OldData.Title || h.OldData.Name);
            const newName = h.NewData && (h.NewData.Title || h.NewData.Name);

            let detail = "";
            if (
                h.EntityType === "ShoppingListItem" &&
                h.Action === "UPDATE" &&
                h.OldData &&
                h.NewData &&
                h.OldData.IsChecked !== h.NewData.IsChecked
            ) {
                detail = ` — „${escapeHtml(newName)}” (${h.NewData.IsChecked ? "odhaczono" : "odznaczono"})`;
            } else if (
                h.Action === "UPDATE" &&
                oldName &&
                newName &&
                oldName !== newName
            ) {
                detail = ` — „${escapeHtml(oldName)}” → „${escapeHtml(newName)}”`;
            } else if (newName || oldName) {
                detail = ` — „${escapeHtml(newName || oldName)}”`;
            }

            return `<li class="shopping-item"><span class="shopping-name"><strong>[${escapeHtml(entity)} #${escapeHtml(String(h.EntityID))}] ${escapeHtml(label)}</strong>${detail} • kto: <strong>${escapeHtml(h.ChangedBy)}</strong></span><span class="shopping-qty">${escapeHtml(dateStr)}</span></li>`;
        })
        .join("");
}

function loadAllHistory() {
    const historyEl = document.getElementById("global-history-list");
    historyEl.innerHTML =
        '<li class="shopping-empty">Ładowanie historii...</li>';

    fetch("/api/history")
        .then(async (res) => {
            const data = await res.json().catch(() => []);
            if (!res.ok) {
                throw new Error(data.error || "Błąd pobierania historii");
            }
            return data;
        })
        .then((entries) => {
            renderHistoryEntries(
                historyEl,
                entries,
                "Brak zapisanych zmian w historii.",
            );
        })
        .catch((err) => {
            historyEl.innerHTML = `<li class="shopping-empty">${escapeHtml(err.message)}</li>`;
        });
}

function openRecipe(recipe) {
    currentRecipeId = recipe.RecipeID;
    setMessage("detail-feedback", "", "");
    document.getElementById("edit-recipe-form").classList.add("hidden");
    document.getElementById("detail-title").textContent = recipe.Title;
    const contentEl = document.getElementById("detail-content");
    contentEl.innerHTML = "<p>Ładowanie przepisu...</p>";
    showView("recipe-detail-view");

    fetch(`/api/recipes/${encodeURIComponent(recipe.RecipeID)}`)
        .then(async (res) => {
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || "Nie udało się pobrać przepisu");
            }
            return data;
        })
        .then((data) => {
            if (data.Title) {
                document.getElementById("detail-title").textContent =
                    data.Title;
            }
            contentEl.innerHTML = data.html || "<p>Przepis nie ma treści.</p>";
        })
        .catch((err) => {
            contentEl.innerHTML = `<p>${escapeHtml(err.message)}</p>`;
        });
}

function loadRecipes() {
    const list = document.getElementById("recipes-list");
    fetch("/api/recipes")
        .then((res) => res.json())
        .then((data) => {
            list.innerHTML = "";
            if (!Array.isArray(data) || data.length === 0) {
                list.innerHTML =
                    '<li class="recipe-item"><span class="recipe-title">Brak przepisów w bazie</span></li>';
                return;
            }
            data.forEach((recipe) => {
                const li = document.createElement("li");
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = "recipe-btn";
                btn.innerHTML = `<span>${escapeHtml(String(recipe.RecipeID))}. ${escapeHtml(recipe.Title)}</span><span class="recipe-arrow">→</span>`;
                btn.addEventListener("click", () => openRecipe(recipe));
                li.appendChild(btn);
                list.appendChild(li);
            });
        })
        .catch(() => {
            list.innerHTML =
                '<li class="recipe-item"><span class="recipe-title">Błąd pobierania przepisów</span></li>';
        });
}

function sortShoppingItems(items) {
    return [...items].sort((a, b) => {
        const aChecked = Boolean(a.IsChecked) ? 1 : 0;
        const bChecked = Boolean(b.IsChecked) ? 1 : 0;
        if (aChecked !== bChecked) return aChecked - bChecked;
        return String(a.Name || "").localeCompare(String(b.Name || ""), "pl");
    });
}

function renderShoppingList(items) {
    const listEl = document.getElementById("shopping-list-items");
    listEl.innerHTML = "";

    if (!Array.isArray(items) || items.length === 0) {
        listEl.innerHTML =
            '<li class="shopping-empty">Lista zakupów jest pusta. Wejdź w przepis i kliknij „+” lub dopisz własną rzecz powyżej.</li>';
        return;
    }

    items.forEach((item) => {
        const li = document.createElement("li");
        li.dataset.itemId = String(item.ItemID);
        li.className = `shopping-item ${item.IsChecked ? "checked" : ""}`;

        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.className = "shopping-checkbox";
        checkbox.checked = Boolean(item.IsChecked);

        checkbox.addEventListener("change", () => {
            const nextChecked = checkbox.checked;
            item.IsChecked = nextChecked;
            li.classList.toggle("checked", nextChecked);
            li.classList.add("settling");

            fetch(
                `/api/shopping-list/items/${encodeURIComponent(item.ItemID)}`,
                {
                    method: "PATCH",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({ IsChecked: nextChecked }),
                },
            ).catch(() => {});

            if (pendingMoveTimers.has(item.ItemID)) {
                clearTimeout(pendingMoveTimers.get(item.ItemID));
            }

            const timer = setTimeout(() => {
                pendingMoveTimers.delete(item.ItemID);
                const sorted = sortShoppingItems(shoppingItemsCache);
                shoppingItemsCache = sorted;
                renderShoppingList(sorted);
            }, 420);

            pendingMoveTimers.set(item.ItemID, timer);
        });

        const nameSpan = document.createElement("span");
        nameSpan.className = "shopping-name";
        nameSpan.textContent = item.Name;

        const qtyText = formatQty(item.Quantity);
        const unitText = item.Unit ? ` ${item.Unit}` : "";
        const qtySpan = document.createElement("span");
        qtySpan.className = "shopping-qty";
        qtySpan.textContent = qtyText ? `${qtyText}${unitText}` : "";

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "remove-item-btn";
        delBtn.textContent = "Usuń";
        delBtn.addEventListener("click", () => {
            li.classList.add("removing");
            setTimeout(() => {
                fetch(
                    `/api/shopping-list/items/${encodeURIComponent(item.ItemID)}`,
                    {
                        method: "DELETE",
                    },
                ).then(() => {
                    shoppingItemsCache = shoppingItemsCache.filter(
                        (x) => x.ItemID !== item.ItemID,
                    );
                    renderShoppingList(shoppingItemsCache);
                });
            }, 180);
        });

        li.appendChild(checkbox);
        li.appendChild(nameSpan);
        if (qtySpan.textContent) {
            li.appendChild(qtySpan);
        }
        li.appendChild(delBtn);
        listEl.appendChild(li);
    });
}

function loadShoppingList() {
    const listEl = document.getElementById("shopping-list-items");
    fetch("/api/shopping-list")
        .then(async (res) => {
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || "Błąd pobierania listy zakupów");
            }
            return data;
        })
        .then((data) => {
            const items = Array.isArray(data.items) ? data.items : [];
            shoppingItemsCache = items;
            renderShoppingList(items);
        })
        .catch(() => {
            listEl.innerHTML =
                '<li class="shopping-empty">Nie udało się pobrać listy zakupów.</li>';
        });
}

const shoppingUnitControl = (() => {
    const select = document.getElementById("item-unit");
    const customInput = document.getElementById("item-unit-custom");

    COMMON_UNITS.forEach((u) => {
        const opt = document.createElement("option");
        opt.value = u.value;
        opt.textContent = u.label;
        select.appendChild(opt);
    });
    const customOpt = document.createElement("option");
    customOpt.value = "__custom__";
    customOpt.textContent = "Inna...";
    select.appendChild(customOpt);

    select.value = "szt";

    const sync = () => {
        const isCustom = select.value === "__custom__";
        customInput.classList.toggle("hidden", !isCustom);
        if (!isCustom) customInput.value = "";
    };

    select.addEventListener("change", sync);

    return {
        getValue: () =>
            select.value === "__custom__"
                ? customInput.value.trim()
                : select.value,
        reset: () => {
            select.value = "szt";
            customInput.value = "";
            sync();
        },
    };
})();

document
    .getElementById("btn-add-to-list")
    .addEventListener("click", addCurrentRecipeToShoppingList);

document
    .getElementById("btn-delete-recipe")
    .addEventListener("click", deleteCurrentRecipe);

document.getElementById("btn-edit-recipe").addEventListener("click", () => {
    const form = document.getElementById("edit-recipe-form");
    document.getElementById("edit-title").value =
        document.getElementById("detail-title").textContent || "";
    document.getElementById("edit-content").value =
        document.getElementById("detail-content").innerText || "";
    form.classList.toggle("hidden");
});

document.getElementById("btn-cancel-edit").addEventListener("click", () => {
    document.getElementById("edit-recipe-form").classList.add("hidden");
});

document.getElementById("edit-recipe-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!currentRecipeId) return;

    const Title = document.getElementById("edit-title").value.trim();
    const Content = document.getElementById("edit-content").value.trim();

    fetch(`/api/recipes/${encodeURIComponent(currentRecipeId)}`, {
        method: "PUT",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ Title, Content }),
    })
        .then(async (res) => {
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || "Nie udało się zapisać zmian");
            }
            openRecipe({ RecipeID: currentRecipeId, Title });
            setMessage(
                "detail-feedback",
                data.message || "Zaktualizowano przepis",
                "ok",
            );
        })
        .catch((err) => {
            setMessage("detail-feedback", err.message, "error");
        });
});

document
    .getElementById("btn-add-ingredient-row")
    .addEventListener("click", () => addIngredientRow("", "", "g"));

document
    .getElementById("add-shopping-item-form")
    .addEventListener("submit", function (e) {
        e.preventDefault();
        const Name = document.getElementById("item-name").value.trim();
        const Quantity = document.getElementById("item-qty").value;
        const Unit = shoppingUnitControl.getValue();

        fetch("/api/shopping-list/items", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ Name, Quantity, Unit }),
        })
            .then(async (res) => {
                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                    setMessage(
                        "shopping-message",
                        data.error || "Błąd dodawania pozycji",
                        "error",
                    );
                    return;
                }
                setMessage(
                    "shopping-message",
                    data.message || "Dodano produkt",
                    "ok",
                );
                e.target.reset();
                document.getElementById("item-qty").value = "1";
                shoppingUnitControl.reset();
                loadShoppingList();
            })
            .catch(() => {
                setMessage(
                    "shopping-message",
                    "Błąd połączenia z API",
                    "error",
                );
            });
    });

document
    .getElementById("add-recipe-form")
    .addEventListener("submit", function (e) {
        e.preventDefault();
        const Title = document.getElementById("title").value.trim();
        const Content = document.getElementById("content").value;

        const Ingredients = Array.from(
            document.querySelectorAll(
                "#recipe-ingredients-container .ingredient-row",
            ),
        )
            .map((row) => ({
                Name: row.querySelector(".ing-name").value.trim(),
                Quantity: row.querySelector(".ing-qty").value,
                Unit: typeof row._getUnit === "function" ? row._getUnit() : "",
            }))
            .filter((item) => item.Name !== "" || item.Quantity !== "");
        fetch("/api/recipes", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ Title, Content, Ingredients }),
        })
            .then(async (res) => {
                const data = await res.json();
                if (!res.ok) {
                    setMessage(
                        "form-message",
                        data.error || "Błąd podczas zapisu przepisu",
                        "error",
                    );
                    return;
                }
                setMessage(
                    "form-message",
                    data.message || "Dodano przepis",
                    "ok",
                );
                e.target.reset();
                resetRecipeIngredientsBuilder();
            })
            .catch(() => {
                setMessage("form-message", "Błąd połączenia z API", "error");
            });
    });

resetRecipeIngredientsBuilder();
loadRecipes();
