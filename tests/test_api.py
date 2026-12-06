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
        "FileName": "test.md",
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
            "FileName": "a.md",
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
