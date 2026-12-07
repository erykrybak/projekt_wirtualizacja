# Projekt: Przepisy i lista zakupów

## Cel projektu

Aplikacja ma na celu ułatwić zarządzanie zakupami i przygotowywanie posiłków. Pozwoli na trzymanie wszystkich ulubionych i sprawdzonych przepisów w jednym miejscu. Po wybraniu przepisu potrawy, automatycznie doda na listę zakupów potrzebne składniki.

## Uruchomienie

### Wymagania:

Przygotowanie pliku .env zgodnie z .env.example projektu przed uruchomieniem aplikacji

### Uruchomienie aplikacji:

Budowa obrazu:

```bash
docker compose up -d --build
```

Uruchomienie:

```
docker compose up -d
```

### Uruchomienie testów:

Wszystkie testy:

```
docker compose -f docker-compose.yml --profile test run --rm tests
```

Uruchomienie wybranych testów/testów z dodatkowymi opcjami:

```
docker compose -f docker-compose.yml --profile test run --rm tests \
  sh -c "pip install --no-cache-dir -r requirements.txt && pytest -v -o cache_dir=/tmp/pytest_cache -k nazwa_testu"
```

## Dokumentacja

### Budowa

Reverse proxy:

- Obraz kontenera: nginx:alpine
- Port: 8080:80
- Sieci:
    - public-network
    - app-network
    - monitoring-network
- Uruchamia się po starcie frontendu i otrzymanie statusu `healthy` od backendu

Frontend:

- Obraz kontenera: build:./frontend
- Port: expose na 8080
- Sieć: app-network
- Uruchamia się po otrzymaniu statusu `healthy` od backendu

Backend:

- Obraz kontenera: build:./backend
    - node:26-alpine
- Port: expose na 3000
- Sieci:
    - app-network
    - db-network
    - monitoring-network
- Używa zmiennych środowiskowych z pliku `.env`
- Uruchamia się po pozytywnym `healtcheck` od bazy danych i redisa
- Stan monitorowany poprzez `healtcheck` co 10 s

Database:

- Obraz: mysql 9.7
- Inicjalizacja z `./db/init.sql`
- Sieć: db-network
- Używa zmiennych środowiskowych z pliku `.env`
- Używa losowego hasła dla roota
- Wolumen: `mysql-data`
- Stan monitorowany co 5 sekund poleceniem `mysqladmin ping`

Redis:

- Obraz: resid:alpine
- Sieć: db-network
- Cache list i szczegółów przepisów z TTL 60 s

Prometheus:

- Obraz: prometheus v3.5.0
- Port: expose na 9090
- Sieć: monitoring-netowrk
- Odpytuje backend:3000 co 5s

Grafana:

- Obraz: grafana 12.2.0
- Port: expose na 3000
- Sieć: monitoring-network
- Wolumen: grafana-data
- Przedstawia dane na wykresach
- Używa zmiennych środowiskowych z pliku `.env`

Tests:

- Obraz: python 3.12-slim
- Sieci:
    - public-network
    - app-network
- Obsługuje testy aplikacji

Sieci:

- public-network
- app-network (internal)
- db-network (internal)
- monitoring-netowrk (internal)

### Format wymiany danych

#### 1. Obsługa stanu aplikacji

1. Sprawdzenie stanu komponentów aplikacji

- Endpoint: `GET /health`
- Opis: sprawdzenie czy serwer odpowiada i czy ma poprawne połączenie z bazą danych
- Odpowiedź `200 OK`:

```json
{
    "status": "ok",
    "message": "Backend łączy się z bazą"
}
```

- Odpowiedź `503 Service Unavailable`:

```json
{
    "status": "error",
    "message": "Brak połączenia z bazą"
}
```

2. Ekspozycja metryk dla prometheusa

- Endpoint: GET /metrics
- Odpowiedź `200 OK`:
  tekstowy format metryk Prometheus `promClient.register.contentType`
- Odpowiedż `500 Internal Server Error`:

```json
{
    "error": "Błąd generowania metryk"
}
```

#### 2. Obsługa przepisów

1. Pobieranie wszystkich przepisów

- Endpoint: `GET /api/recipes`
- Opis: Zwraca listę wszystkich przepisów z bazy danych
- Odpowiedź `200 OK`:

```json
[
    {
        "RecipeID": 1,
        "Title": "Naleśniki"
    },
    {
        "RecipeID": 2,
        "Title": "Spaghetti Bolognese"
    }
]
```

- Odpowiedź `500 Internal Server Error`:

```json
{
    "error": "Błąd bazy danych"
}
```

2. Pobieranie konkretnego przepisu

- Endpoint: `GET /api/recipes/:id`
- Opis: Zwraca przepis o podanym id
- Odpowiedź `200 OK`:

```json
{
    "RecipeID": 1,
    "Title": "Naleśniki",
    "html": "<kod html z przepisem>"
}
```

- Odpowiedź `404 Not Found`:

```json
{
    "error": "Nie znaleziono przepisu"
}
```

3. Dodawanie nowego przepisu

- Endpoint: `POST /api/recipes`
- Nagłówki: `Content-Type: application/json`
- Request Body:

```json
{
    "Title": "Jajecznica",
    "Content": "<treść przepisu w formacie markdown>"
    "Ingredients": [
        {
            "Name": "Jajka",
            "Quantity": 3,
            "Unit": "szt"
        }
    ]
}
```

- Odpowiedź `201 Created`:

```json
{
    "message": "Utworzono przepis wraz ze składnikami",
    "id": 3
}
```

- Odpowiedź `400 Bad Request`:

```json
{
    "error": "Pola 'Title' (max 255 znaków) i 'Content' muszą być niepustymi tekstami"
}

{
    "error": "Nieprawidłowy format JSON"
}

{
    "error":"Każdy składnik musi mieć nazwę oraz ilość większą od 0"
}
```

- Odpowiedź `409`:

```json
{
    "error": "Przepis o podanym tytule już istnieje"
}
```

- Odpowiedź `500`:

```json
{
    "error": "Błąd bazy danych"
}

{
    "error": "Nie udało się zapisać składników przepisu"
}
```

4. Aktualizacja przepisu

- Endpoint: `PUT /api/recipes/:id`
- Cel: Aktualizacja już istniejącego przepisu
- Nagłówki: `Content-Type: application/json`
- Żądanie:

```
{
    "Title": "<edytowana nazwa przepisu>",
    "Content": "<edytowany przepis>"
}
```

- Odpowiedź `200 OK`:

```
{
    "message": "Zaktualizowano przepis",
    "id": 1
}
```

- Odpowiedzi błędów: `400` - błąd walidacji, `404` - brak podanego przepisu, `409` - próba zmiany tytułu na tytuł już istniejący, `500` - błąd bazy danych

5. Usuwanie przepisu

- Endpoint: `DELETE /api/recipes/:id`
- Opis: Usunięcie przepisu o wskazanym id z bazy danych
- Odpowiedź `200 OK`:

```json
{
    "message": "Przepis został usunięty"
}
```

- Odpowiedź `404 Not Found`:

```json
{
    "error": "Nie znaleziono przepisu do usunięcia"
}
```

- Odpowiedź `500`:

```
{
    "error": "Błąd bazy danych"
}
```

#### 3. Obsługa list zakupów

1. Lista zakupów

- Endpoint: `GET /api/shopping-list`
- Cel: pobranie lub utworzenie listy zakupów dla bieżącej sesji
- Odpowiedź `200 OK`:

```
{
    "ShoppingListID": 1,
    "Name": "Moja lista zakupów",
    "items": [
        {
            "ItemID": 1,
            "IngredientID": 3,
            "Name": "Jajka",
            "Quantity": "3.00",
            "Unit": "szt",
            "IsChecked": 0
        }
    ]
}
```

- Odpowiedź `500` - błąd pobierania listy zakupów lub błąd bazy danych

2. Dodanie składników na listę zakupów

- Endpoint: POST /api/shopping-list/from-recipe/:id
- Cel: dodanie składników z przepisu o podanym id do listy zakupów sesji, jeśli pozycja już istnieje na liście zakupów, to tylko ilość składnika jest sumowana
- Odpowiedź `200 OK`:

```
{
    "message": "Dodano składniki przepisu do listy zakupów",
    "addedCount": 7
}
```

- Odpowiedź błędów: `404` - przepis nie istnieje lub brak składników w bazie, `500` - błąd pobierania listy zakupów, błąd bazy danych lub błąd zapisu na listę

3. Dodanie pojedynczego produktu na listę

- Endpoint: `POST /api/shopping-list/items`
- Cel: dodanie pojedynczego produktu do listy zakupów lub zwiększenie ilości produktu już znajdującego się na liście
- Żądanie:

```
{
    "Name": "Chleb",
    "Quantity": 1,
    "Unit": "szt"
}
```

- Odpowiedź `201`:

```
{
    "message": "Dodano produkt do listy zakupów",
    "id": 5
}
```

- Odpowiedzi błędów: `400` - nieprawidłowy format JSON lub niepoprawna nazwa produktu lub ilość nie większa od zera, `500` - błąd pobierania listy zakupów, błąd bazy danych, błąd pobierania składnika, błąd aktualizacji listy lub błąd dodawania do listy

4. Aktualizacja odznaczonych produktów na liście

- Endpoint: `PATCH /api/shopping-list/items/:id`
- Żądanie:

```
{
    "IsChecked": true
}
```

- Odpowiedź `200 OK`:

```
{
    "message": "Zaktualizowano pozycję"
}
```

- Odpowiedzi błędów: `400` - nieprawidłowy format JSON lub pole checked nie jest wartością logiczną, `404` - nie znaleziono pozycji na liście, `500` - błąd pobierania listy zakupów lub błąd bazy danych

5. Usunięcie określonej pozycji z listy zakupów

- Endpoint: `DELETE /api/shopping-list/items/:id`
- Odpowiedź `200 OK`:

```
{
    "message": "Usunięto pozycję z listy"
}
```

- Odpowiedzi błędów: `404` - nie znaleziono pozycji na liście, `500` - błąd pobierania listy zakupów lub błąd bazy danych

#### 4. Historia zmian

1. Pobranie 100 najnowszych wpisów z `RecordHistory`

- Odpowiedź `200 OK`:

```
[
    {
        "HistoryID": 12,
        "EntityType": "Recipe",
        "EntityID": "1",
        "Action": "UPDATE",
        "ChangedBy": "session:12345678-1234-4123 (172.18.0.2)",
        "ChangedAt": "2026-12-07T12:40:00.000Z",
        "OldData": {
            "Title": "Naleśniki",
            "Content": "..."
        },
        "NewData": {
            "Title": "Naleśniki klasyczne",
            "Content": "..."
        }
    }
]
```

- Odpowiedź `500` - błąd bazy danych

2. Pobranie historii zmian dla konkretnego przepisu

- Endpoint: `GET /api/recipes/:id/history`
- Odpowiedź `200 OK` - tablica obiektów w formacie JSON o strukturze podanej powyżej
- Odpowiedź `500` - błąd bazy danych

3. Pobranie historii zmian dla pozycji na liście zakupów o podanym identyfikatorze

- Endpoint `GET /api/shopping-list/items/:id/history`
- Odpowiedź `200 OK` - tablica obiektów w formacie JSON o strukturze jak powyżej
- Odpowiedź `500` - błąd bazy danych

## Sekcja AI:

- wygenerowany css
- logika podziału na sekcje w html za pomocą js
- konsultacja w sprawie podstawowych zabezpieczeń przed xss i walidacji wprowadzanych danych
- pomoc przy konfiguracji redisa
- konsultacja logiki baz danych
- spradzanie kodu pod kątem błędów, poprawa składni
- część edpointów i testów
- formuły grafany
