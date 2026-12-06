CREATE TABLE IF NOT EXISTS Recipes (
    RecipeID int PRIMARY KEY AUTO_INCREMENT, 
    Title varchar(255) NOT NULL UNIQUE, 
    FileName varchar(255) NOT NULL,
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
    PRIMARY KEY (RecipeID, IngredientID),
    FOREIGN KEY (RecipeID) REFERENCES Recipes(RecipeID) ON DELETE CASCADE,
    FOREIGN KEY (IngredientID) REFERENCES Ingredients(IngredientID) ON DELETE CASCADE,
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



INSERT INTO Recipes (Title, FileName) VALUES
('Naleśniki', 'nalesniki.md'),
('Spaghetti Bolognese', 'spaghetti.md'),
('Szakszuka', 'szakszuka.md')
ON DUPLICATE KEY UPDATE
    FileName = VALUES(FileName);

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
