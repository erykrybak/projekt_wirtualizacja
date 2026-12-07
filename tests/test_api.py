import requests


def test_health_ok(client, base_url):
    res = client.get(f"{base_url}/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"


def test_not_found_route(client, base_url):
    res = client.get(f"{base_url}/api/aaa")
    assert res.status_code == 404


def test_get_recipe_list(client, base_url):
    res = client.get(f"{base_url}/api/recipes")
    assert res.status_code == 200
    recipes = res.json()
    assert isinstance(recipes, list)
    assert any(r["Title"] == "Naleśniki" for r in recipes)


def test_get_recipe_by_id_ok_and_404(client, base_url):
    res_ok = client.get(f"{base_url}/api/recipes/1")
    assert res_ok.status_code == 200
    r = res_ok.json()
    assert r["RecipeID"] == 1
    assert "Title" in r
    assert "html" in r

    res_404 = client.get(f"{base_url}/api/recipes/2137")
    assert res_404.status_code == 404
    assert "error" in res_404.json()


def test_create_get_delete_recipe(client, base_url):
    payload = {
        "Title": "Testowy przepis",
        "Content": "## Test",
        "Ingredients": [
            {"Name": "a", "Quantity": 2, "Unit": "a"},
        ],
    }

    res_create = client.post(f"{base_url}/api/recipes", json=payload)
    assert res_create.status_code == 201
    created = res_create.json()
    id = created["id"]
    assert isinstance(id, int)

    res_get = client.get(f"{base_url}/api/recipes/{id}")
    assert res_get.status_code == 200
    assert res_get.json()["Title"] == "Testowy przepis"
    assert "a" in res_get.json()["html"]

    res_del = client.delete(f"{base_url}/api/recipes/{id}")
    assert res_del.status_code == 200

    res_after = client.get(f"{base_url}/api/recipes/{id}")
    assert res_after.status_code == 404


def test_delete_recipe_404(client, base_url):
    res = client.delete(f"{base_url}/api/recipes/2137")
    assert res.status_code == 404


def test_recipe_validation_errors(client, base_url):
    json_bad = client.post(
        f"{base_url}/api/recipes",
        data="{zly-json",
        headers={"Content-Type": "application/json"},
    )
    assert json_bad.status_code == 400

    fields_missing = client.post(f"{base_url}/api/recipes", json={"Title": "a"})
    assert fields_missing.status_code == 400

    ingredients_bad = client.post(
        f"{base_url}/api/recipes",
        json={
            "Title": "Tests",
            "Content": "## Test",
            "Ingredients": [{"Name": "AAA", "Quantity": 0, "Unit": "g"}],
        },
    )
    assert ingredients_bad.status_code == 400


def test_shopping_list(client, base_url):
    res = client.get(f"{base_url}/api/shopping-list")
    assert res.status_code == 200
    assert res.json()["items"] == []

    assert client.post(f"{base_url}/api/shopping-list/from-recipe/1").status_code == 200
    assert (
        client.post(f"{base_url}/api/shopping-list/from-recipe/999999").status_code
        == 404
    )

    assert (
        client.post(
            f"{base_url}/api/shopping-list/items",
            json={"Name": "Chleb", "Quantity": 1, "Unit": "szt"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"{base_url}/api/shopping-list/items",
            json={"Name": "", "Quantity": 0},
        ).status_code
        == 400
    )

    items = client.get(f"{base_url}/api/shopping-list").json()["items"]
    item_id = next(i["ItemID"] for i in items if i["Name"] == "Chleb")

    assert (
        client.patch(
            f"{base_url}/api/shopping-list/items/{item_id}",
            json={"IsChecked": True},
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"{base_url}/api/shopping-list/items/{item_id}",
            json={"IsChecked": "aaa"},
        ).status_code
        == 400
    )
    assert (
        client.patch(
            f"{base_url}/api/shopping-list/items/999999",
            json={"IsChecked": True},
        ).status_code
        == 404
    )

    assert (
        client.delete(f"{base_url}/api/shopping-list/items/{item_id}").status_code
        == 200
    )
    assert (
        client.delete(f"{base_url}/api/shopping-list/items/{item_id}").status_code
        == 404
    )


def test_recipe_duplicate_title_409(client, base_url):
    payload = {"Title": "Duplikat testowy 409", "Content": "## Treść"}
    r1 = client.post(f"{base_url}/api/recipes", json=payload)
    assert r1.status_code == 201
    rid = r1.json()["id"]
    try:
        assert client.post(f"{base_url}/api/recipes", json=payload).status_code == 409
    finally:
        client.delete(f"{base_url}/api/recipes/{rid}")


def test_recipe_update_and_history(client, base_url):

    res_create = client.post(
        f"{base_url}/api/recipes",
        json={"Title": "Przepis do historii", "Content": "Wersja 1"},
    )
    assert res_create.status_code == 201
    recipe_id = res_create.json()["id"]

    res_upd_400 = client.put(
        f"{base_url}/api/recipes/{recipe_id}",
        json={"Title": ""},
    )
    assert res_upd_400.status_code == 400

    res_upd_404 = client.put(
        f"{base_url}/api/recipes/999999",
        json={"Title": "Nieistniejący", "Content": "Treść"},
    )
    assert res_upd_404.status_code == 404

    res_upd = client.put(
        f"{base_url}/api/recipes/{recipe_id}",
        json={"Title": "Przepis do historii (v2)", "Content": "Wersja 2"},
    )
    assert res_upd.status_code == 200

    res_get = client.get(f"{base_url}/api/recipes/{recipe_id}")
    assert res_get.status_code == 200
    assert res_get.json()["Title"] == "Przepis do historii (v2)"

    res_del = client.delete(
        f"{base_url}/api/recipes/{recipe_id}",
    )
    assert res_del.status_code == 200

    res_hist = client.get(f"{base_url}/api/recipes/{recipe_id}/history")
    assert res_hist.status_code == 200
    history = res_hist.json()
    actions = [item["Action"] for item in history]
    assert set(actions) >= {"INSERT", "UPDATE", "DELETE"}
    assert all(item["ChangedBy"].startswith("session:pytest-") for item in history)


def test_shopping_item_history(client, base_url):

    res_add = client.post(
        f"{base_url}/api/shopping-list/items",
        json={"Name": "Masło audytowe", "Quantity": 1, "Unit": "szt"},
    )
    assert res_add.status_code == 201
    item_id = res_add.json()["id"]

    res_patch = client.patch(
        f"{base_url}/api/shopping-list/items/{item_id}",
        json={"IsChecked": True},
    )
    assert res_patch.status_code == 200

    res_del = client.delete(
        f"{base_url}/api/shopping-list/items/{item_id}",
    )
    assert res_del.status_code == 200

    res_hist = client.get(f"{base_url}/api/shopping-list/items/{item_id}/history")
    assert res_hist.status_code == 200
    history = res_hist.json()
    actions = [item["Action"] for item in history]
    assert set(actions) >= {"INSERT", "UPDATE", "DELETE"}
    assert all(item["ChangedBy"].startswith("session:pytest-") for item in history)

    res_all_hist = client.get(f"{base_url}/api/history")
    assert res_all_hist.status_code == 200
    assert len(res_all_hist.json()) >= 1
