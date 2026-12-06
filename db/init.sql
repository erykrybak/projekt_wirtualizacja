CREATE TABLE IF NOT EXISTS Recipes (
    RecipeID int PRIMARY KEY AUTO_INCREMENT, 
    Title varchar(255) NOT NULL UNIQUE, 
    Content MEDIUMTEXT NOT NULL,
    CreatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UpdatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    IsDeleted boolean NOT NULL DEFAULT FALSE,
    DeletedAt timestamp NULL DEFAULT NULL
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Ingredients (
    IngredientID int PRIMARY KEY AUTO_INCREMENT,
    Name varchar(100) NOT NULL UNIQUE,
    CreatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UpdatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    IsDeleted boolean NOT NULL DEFAULT FALSE,
    DeletedAt timestamp NULL DEFAULT NULL
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS RecipeIngredients (
    RecipeID int,
    IngredientID int,
    Quantity decimal(10, 2) NOT NULL,
    Unit varchar(50),
    CreatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UpdatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    IsDeleted boolean NOT NULL DEFAULT FALSE,
    DeletedAt timestamp NULL DEFAULT NULL,
    PRIMARY KEY (RecipeID, IngredientID),
    CONSTRAINT fk_ri_recipe FOREIGN KEY (RecipeID) REFERENCES Recipes(RecipeID) ON DELETE CASCADE,
    CONSTRAINT fk_ri_ingredient FOREIGN KEY (IngredientID) REFERENCES Ingredients(IngredientID) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ShoppingLists (
    ShoppingListID int PRIMARY KEY AUTO_INCREMENT,
    SessionKey varchar(64) NOT NULL UNIQUE,
    Name varchar(255) NOT NULL DEFAULT 'Lista zakupów',
    CreatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UpdatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    IsDeleted boolean NOT NULL DEFAULT FALSE,
    DeletedAt timestamp NULL DEFAULT NULL
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ShoppingListItems (
    ItemID int PRIMARY KEY AUTO_INCREMENT,
    ShoppingListID int NOT NULL,
    IngredientID int NOT NULL,
    Quantity decimal(10, 2),
    Unit varchar(50),
    IsChecked BOOLEAN DEFAULT FALSE,
    FOREIGN KEY (ShoppingListID) REFERENCES ShoppingLists(ShoppingListID) ON DELETE CASCADE,
    FOREIGN KEY (IngredientID) REFERENCES Ingredients(IngredientID) ON DELETE CASCADE,
    CreatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UpdatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    IsDeleted boolean NOT NULL DEFAULT FALSE,
    DeletedAt timestamp NULL DEFAULT NULL,
    UNIQUE KEY uq_shopping_list_ingredient (ShoppingListID, IngredientID),
    CONSTRAINT fk_sli_list FOREIGN KEY (ShoppingListID) REFERENCES ShoppingLists(ShoppingListID) ON DELETE CASCADE,
    CONSTRAINT fk_sli_ingredient FOREIGN KEY (IngredientID) REFERENCES Ingredients(IngredientID) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Alerts (
    AlertID int PRIMARY KEY AUTO_INCREMENT,
    RuleName varchar(100) NOT NULL,
    Severity varchar(20) NOT NULL DEFAULT 'warning',
    Message varchar(255) NOT NULL,
    EventCount int NOT NULL,
    CreatedAt timestamp DEFAULT CURRENT_TIMESTAMP
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS RecordHistory (
    HistoryID bigint PRIMARY KEY AUTO_INCREMENT,
    EntityType varchar(50) NOT NULL,
    EntityID varchar(100) NOT NULL,
    Action enum('INSERT', 'UPDATE', 'DELETE') NOT NULL,
    ChangedBy varchar(100) NOT NULL DEFAULT 'system',
    ChangedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    OldData json NULL,
    NewData json NULL,
    INDEX idx_entity_history (EntityType, EntityID, ChangedAt),
    INDEX idx_changed_at (ChangedAt),
    INDEX idx_changed_by (ChangedBy)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO Recipes (Title, Content) VALUES
('Naleśniki', '# Naleśniki\n\n## Składniki:\n- 3 jajka\n- 1,5 szklanki mąki\n- 1,5 szklanki mleka\n- ok. 1 szklanka wody (zwykła lub gazowana)\n- 1 łyżka oleju\n- 2 szczypty soli\n- opcjonalnie trochę cukru\n\n---\n\n## Przepis\n\nWszystkie składniki umieść w misce. Miksuj ciasto przez kilka minut na gładką masę. Nagrzej dobrze płaską patelnię. Do pierwszego naleśnika możesz natłuścić patelnię odrobiną masła lub oleju. Wlej na patelnię tylko tyle ciasta, żeby masa przykryła całą powierzchnię patelni. Możesz nawet odlać nadmiar ciasta z powrotem do miski. Gdy brzegi naleśnika zaczną odchodzić od patleni (po ok. 40-50 sekundach), przewróć go na drugą stronę. W ten sposób usmaż wszystkie naleśniki.'),
('Spaghetti Bolognese', '# Spaghetti Bolognese\n\n## Składniki:\n- 500 g wołowiny z odrobiną wieprzowiny\n- 200 g surowego boczku\n- 1 l bulionu wołowego\n- 3/4 szklanki wytrawnego wina białego\n- 400 g pomidorów z puszki w kawałkach\n- 3 łyżki koncentratu pomidorowego\n- 10 g czosnku (2 ząbki)\n- 250-300 g cebuli (1 duża cebula)\n- 180 g selera naciowego (3 łodygi)\n- 200 g marchewki (1-2 marchewki)\n- łyżeczka soli\n- łyżeczka oregano\n- łyżeczka pieprzu\n- 500 g makaronu spaghetti\n- do posypania: tarty parmezan, listki bazylii\n\n---\n\n## Przepis:\n\n### Krok 1. Podsmaż cebulę i czosnek\nPrzygotuj sobie średnią patelnię z grubym dnem. Zacznij ją nagrzewać. Dodaj dwie łyżki oleju do smażenia. Na patelnię wyłóż obraną i drobno posiekaną cebulę. Podsmażaj cebulkę na średniej mocy palnika przez około 8 minut, aż zrobi się rumiana. Po tym czasie dodaj tej dwa ząbki czosnku. Obierz je wcześniej i pokrój w plasterki. Cebulę z czosnkiem podsmażaj jeszcze dwie minuty.\n\n### Krok 2. Przygotuj warzywa\nW trakcie podsmażania cebuli przygotuj pozostałe warzywa. Marchewki obierz i pokrój w bardzo drobną kosteczkę. Tak samo drobno pokrój również łodygi selera naciowego (2-4 w zależności od grubości). Warzywa dodaj na patelnię z cebulą i czosnkiem. Całość podsmażaj na średniej mocy palnika przez pięć minut. Po tym czasie wszystkie warzywa przełóż do garnka o pojemności nie mniejszej niż 2,5 litra, w którym będziesz szykować sos do spaghetti. Póki co nie nagrzewaj jeszcze garnka z warzywami.\n\n### Krok 3. Usmaż mięso\nPotrzebujesz też około 500 gramów mięsa wołowego lub też mieszanki mięsa wołowego i wieprzowego. Mięso zmiel w maszynce na średnich lub małych oczkach. Jeśli nie masz maszynki, to polecam zakup mięsa u rzeźnika z możliwością zmielenia mięsa na miejscu w sklepie.\n\nZmielone mięso umieść na patelni po warzywach. Dodaj dwie łyżki oleju do smażenia i podsmażaj mięso przez 10 minut. Przez cały czas polecam mieszać je przy pomocy drewniane łyżki, by dokładnie porozdzielać zmielone bryłki mięsa.\n\n>Porada\n>Jeśli chcesz dodać również boczek surowy (lub też Guanciale albo Pancetta), to najpierw pokrój go drobno i dodaj na patelnię przed wołowiną. Czyli: dwie łyżki oleju, następnie drobno pokrojony boczek a po około 5 minutach podsmażania również mięso mielone.\n\n### Krok 4. Połącz mięso i warzywa\nPo 10 minutach podsmażone mięso przełóż do garnka, w którym czekają już warzywa.\n\n### Krok 5. Dodaj płyny\nDo garnka wlej litr gorącego bulionu wołowego lub drobiowego oraz 3/4 szklanki wytrawnego wina. Sos boloński szykuje się zazwyczaj na winie białym, ale czerwone też się nada. Jeśli nie chcesz dodawać wina do sosu, to możesz wlać więcej bulionu lub też wino zastąpić sokiem jabłkowym. Trzeba mieć jednak na uwadze to, że sos wyjdzie wówczas dość słodki.\n\n>Uwaga:\n>Często występuje problem z odparowaniem nadmiaru płynu. Polecam zatem wlać na początek do 500 ml bulionu i w razie potrzeby pod koniec uzupełnić jego niedobór.\n\n### Krok 6. Dorzuć przyprawy\nDodaj również przyprawy: po łyżeczce soli i oregano oraz płaska łyżeczka pieprzu. Oregano nie jest obowiązkowe.\n\n### Krok 7. Dodaj pomidory\nKolejno dodaj puszkę pomidorów krojonych lub w całości (razem z sosem) oraz trzy solidne łyżki koncentratu pomidorowego. Jeśli wolisz użyć świeżych pomidorów, to najlepszą odmianą do takiego sosu będą pomidory San Marzano o łącznej wadze do 500 gramów. Te podłużne pomidory można też kupić w puszkach.\n\n### Krok 8. Duś sos pod przykryciem\nDokładnie wymieszaj zawartość garnka. Ustaw średnią moc palnika i zagotuj. Zmniejsz moc palnika do takiej, by sos tylko lekko się gotował i przykryj garnek przykrywką. Sos do spaghetti gotuj tak jeszcze przez dwie godziny.\n\nNa 40 minut przed końcem gotowania wlej również 1/3 szklanki mleka - najlepiej pełnotłustego. Zamieszaj sos i gotuj dalej ostatnie 40 minut (cały czas pod przykrywką).\n\n### Krok 9. Ugotuj makaron\nPod koniec gotowania sosu możesz ugotować makaron. Do garnka wlej wodę i zagotuj. Na ugotowanie 500 gramów suchego makaronu potrzebujesz 5 litrów wody. Wodę posól dopiero, gdy zacznie się gotować. Do wrzątku wsyp łyżkę soli. W garnku umieść makaron i gotuj al dente.\n\nGdy makaron zmięknie na tyle, by całkowicie zanurzyć się w wodzie, możesz go zamieszać. Ugotowany powinien być sprężysty, ale nie łamać się po nawinięciu na palec. Makaron spaghetti gotuję zazwyczaj o minutę dłużej, niż zaleca producent na opakowaniu.\n\nUgotowany makaron przełóż na durszlak i od razu z powrotem do garnka. Makaron ma być mokry.\n\n### Krok 10. Połącz i podawaj\nNa talerze nakładaj porcje makaronu. Na makaron zaś wylewaj gorący sos Bolognese. Każdą porcję polecam posypać dodatkowo tartym parmezanem i udekorować świeżymi listkami bazylii. Jeśli chodzi o sery dojrzewające, to polecam też ser owczy Pecorino Romano oraz ser Grana Padano.'),
('Szakszuka', '# Szakszuka\n\n## Składniki:\n- 500 g świeżych pomidorów (5 mniejszych sztuk)\n- 3 średnie lub duże jajka\n- łyżka masła klarowanego i łyżka oliwy (lub dwie łyżki oliwy)\n- 80 g cebuli (1 mała lub kawałek większej)\n- do 10 g czosnku (2 ząbki)\n- 1/3 łyżeczki słodkiej papryki\n- szczypta pieprzu cayenne\n- szczypta gałki muszkatołowej\n- szczypta kuminu\n- świeża kolendra\n- szczypior\n\n---\n\n## Przepis\nPomidory umyj pod zimną bierzącą wodą i obierz cienko ze skóry. Wytnij twarde fragmenty przy szypułce, a pomidory pokrój dość drobno. Pokrojone pomidory przełóż do miseczki i odczekaj aż na dnie zbierze się nadmiar soku z nasionami. Zlej go do szklanki.\n\nObierz i posiekaj drobno cebulę. Nagrzej średniej wielkości patelnię z grubszym dnem. Na patelni umieść łyżkę masła klarowanego oraz wlej łyżkę oliwy. Cebulę umieść na patelni z tłuszczem i podsmażaj na średniej mocy palnika przez około 10 minut. Cebula ma się zeszklić. Może się też lekko zarumienić.\n\nDwa ząbki czosnku obierz i przeciśnij przez praskę, a następnie dodaj na patelnię z podsmażoną cebulką. Zmniejsz moc palnika do niskiej i podgrzewaj cebulę z czosnkiem nie dłużej niż pięć minut (uważaj, by czosnek się nie rumienił, ponieważ może się zrobić gorzki). Po tym czasie na patelnię dodaj też pomidory oraz przyprawy: 1/3 płaskiej łyżeczki słodkiej papryki; po sporej szczypcie pieprzu cayenne, gałki muszkatołowej i kuminu (kmin rzymski). Całość wymieszaj i podgrzewaj przez pięć minut, aż pomidory ładnie zmiękną.\n\nDo aromatycznego sosu pomidorowego można już wbić trzy jajka. Warto lekko odgarnąć warzywa w trzech miejscach, by zrobić miejsce na jajka. Po kolei wbij jajka do szakszuki. Zmniejsz moc palnika, a patelnię przykryj przykrywką, by białko w jajkach ładnie się ścięło. Zazwyczaj nie trwa to dłużej niż pięć minut. Po tym czasie jeszcze lekko posól całość i posyp siekanym szczypiorkiem i świeżą kolendrą lub natką pietruszki. Listki bazylii oraz kolorowy pieprz też tu pasują. Szakszukę dziel na porcje i od razu podawaj.\n\nSzakszukę podawaj ze świeżym pieczywem lub z grzankami.')
ON DUPLICATE KEY UPDATE
    Content = VALUES(Content);

INSERT INTO Ingredients (Name) VALUES
('Mąka'),
('Mleko'),
('Jajka'),
('Woda'),
('Olej'),
('Sól'),
('Cukier'),
('Wołowina z wieprzowiną'),
('Surowy boczek'),
('Bulion wołowy'),
('Wytrawne białe wino'),
('Pomidory w kawałkach z puszki'),
('Koncentrat pomidorowy'),
('Czosnek'),
('Cebula'),
('Seler naciowy'),
('Marchewka'),
('Oregano'),
('Pieprz'),
('Makaron spaghetti'),
('Parmezan'),
('Listki bazylii'),
('Pomidory'),
('Masło klarowane'),
('Oliwa'),
('Słodka papryka'),
('Pieprz cayenne'),
('Gałka muszkatołowa'),
('Kumin'),
('Kolendra'),
('Szczypior')
ON DUPLICATE KEY UPDATE
    Name = VALUES(Name);

INSERT INTO RecipeIngredients (RecipeID, IngredientID, Quantity, Unit)
SELECT r.RecipeID, i.IngredientID, v.Quantity, v.Unit
FROM (
    SELECT 'Naleśniki' AS RecipeTitle, 'Mąka' AS IngredientName, 1.50 AS Quantity, 'szklanki' AS Unit UNION ALL
    SELECT 'Naleśniki', 'Mleko', 1.50, 'szklanki' UNION ALL
    SELECT 'Naleśniki', 'Jajka', 3.00, 'szt' UNION ALL
    SELECT 'Naleśniki', 'Woda', 1.00, 'szklanka' UNION ALL
    SELECT 'Naleśniki', 'Olej', 1.00, 'łyżka' UNION ALL
    SELECT 'Naleśniki', 'Sól', 2.00, 'szczypty' UNION ALL
    SELECT 'Naleśniki', 'Cukier', 1.00, 'łyżka' UNION ALL

    SELECT 'Spaghetti Bolognese', 'Wołowina z wieprzowiną', 500.00, 'g' UNION ALL
    SELECT 'Spaghetti Bolognese', 'Surowy boczek', 200.00, 'g' UNION ALL
    SELECT 'Spaghetti Bolognese', 'Bulion wołowy', 1.00, 'l' UNION ALL
    SELECT 'Spaghetti Bolognese', 'Wytrawne białe wino', 0.75, 'szklanki' UNION ALL
    SELECT 'Spaghetti Bolognese', 'Pomidory w kawałkach z puszki', 400.00, 'g' UNION ALL
    SELECT 'Spaghetti Bolognese', 'Koncentrat pomidorowy', 3.00, 'łyżki' UNION ALL
    SELECT 'Spaghetti Bolognese', 'Czosnek', 10.00, 'g' UNION ALL
    SELECT 'Spaghetti Bolognese', 'Cebula', 300.00, 'g' UNION ALL
    SELECT 'Spaghetti Bolognese', 'Seler naciowy', 180.00, 'g' UNION ALL
    SELECT 'Spaghetti Bolognese', 'Marchewka', 200.00, 'g' UNION ALL
    SELECT 'Spaghetti Bolognese', 'Sól', 1.00, 'łyżeczka' UNION ALL
    SELECT 'Spaghetti Bolognese', 'Oregano', 1.00, 'łyżeczka' UNION ALL
    SELECT 'Spaghetti Bolognese', 'Pieprz', 1.00, 'łyżeczka' UNION ALL
    SELECT 'Spaghetti Bolognese', 'Makaron spaghetti', 500.00, 'g' UNION ALL
    SELECT 'Spaghetti Bolognese', 'Parmezan', 1.00, 'szt' UNION ALL
    SELECT 'Spaghetti Bolognese', 'Listki bazylii', 10.00, 'szt' UNION ALL

    SELECT 'Szakszuka', 'Pomidory', 500.00, 'g' UNION ALL
    SELECT 'Szakszuka', 'Jajka', 3.00, 'szt' UNION ALL
    SELECT 'Szakszuka', 'Masło klarowane', 1.00, 'łyżka' UNION ALL
    SELECT 'Szakszuka', 'Oliwa', 1.00, 'łyżka' UNION ALL
    SELECT 'Szakszuka', 'Cebula', 80.00, 'g' UNION ALL
    SELECT 'Szakszuka', 'Czosnek', 10.00, 'g' UNION ALL
    SELECT 'Szakszuka', 'Słodka papryka', 0.33, 'łyżeczki' UNION ALL
    SELECT 'Szakszuka', 'Pieprz cayenne', 1.00, 'szczypta' UNION ALL
    SELECT 'Szakszuka', 'Gałka muszkatołowa', 1.00, 'szczypta' UNION ALL
    SELECT 'Szakszuka', 'Kumin', 1.00, 'szczypta' UNION ALL
    SELECT 'Szakszuka', 'Kolendra', 1.00, 'szt' UNION ALL
    SELECT 'Szakszuka', 'Szczypior', 1.00, 'szt'
) AS v
JOIN Recipes r ON r.Title = v.RecipeTitle
JOIN Ingredients i ON i.Name = v.IngredientName
ON DUPLICATE KEY UPDATE
    Quantity = VALUES(Quantity),
    Unit = VALUES(Unit),
    IsDeleted = FALSE,
    DeletedAt = NULL;
