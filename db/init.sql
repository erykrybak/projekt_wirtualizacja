CREATE TABLE Users (
    UserID int PRIMARY KEY AUTO_INCREMENT,
    Username varchar(50) NOT NULL UNIQUE,
    CreatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UpdatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    IsDeleted boolean NOT NULL DEFAULT FALSE,
    DeletedAt timestamp NULL DEFAULT NULL
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE Recipes (
    RecipeID int PRIMARY KEY AUTO_INCREMENT, 
    Title varchar(255) NOT NULL, 
    FileName varchar(255) NOT NULL,
    CreatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UpdatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    IsDeleted boolean NOT NULL DEFAULT FALSE,
    DeletedAt timestamp NULL DEFAULT NULL
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE Ingredients (
    IngredientID int PRIMARY KEY AUTO_INCREMENT,
    Name varchar(100) NOT NULL UNIQUE,
    CreatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UpdatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    IsDeleted boolean NOT NULL DEFAULT FALSE,
    DeletedAt timestamp NULL DEFAULT NULL
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE RecipeIngredients (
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
    DeletedAt timestamp NULL DEFAULT NULL
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE ShoppingLists (
    ShoppingListID int PRIMARY KEY AUTO_INCREMENT,
    SessionKey varchar(64) NOT NULL UNIQUE,
    Name varchar(255) NOT NULL DEFAULT 'Lista zakupów',
    CreatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UpdatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    IsDeleted boolean NOT NULL DEFAULT FALSE,
    DeletedAt timestamp NULL DEFAULT NULL
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE ShoppingListItems (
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
    DeletedAt timestamp NULL DEFAULT NULL
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE Alerts (
    AlertID int PRIMARY KEY AUTO_INCREMENT,
    RuleName varchar(100) NOT NULL,
    Severity varchar(20) NOT NULL DEFAULT 'warning',
    Message varchar(255) NOT NULL,
    EventCount int NOT NULL,
    CreatedAt timestamp DEFAULT CURRENT_TIMESTAMP
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE RecordHistory (
    HistoryID bigint PRIMARY KEY AUTO_INCREMENT,
    EntityType varchar(50) NOT NULL,
    EntityID varchar(100) NOT NULL,
    Action enum('INSERT', 'UPDATE', 'DELETE') NOT NULL,
    ChangedBy varchar(100) NOT NULL DEFAULT 'system',
    ChangedByUserID int NULL,
    ChangedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    OldData json NULL,
    NewData json NULL,
    CONSTRAINT fk_RecordHistory_User FOREIGN KEY (ChangedByUserID)
        REFERENCES Users(UserID) ON DELETE SET NULL,
    INDEX idx_entity_history (EntityType, EntityID, ChangedAt),
    INDEX idx_changed_at (ChangedAt),
    INDEX idx_changed_by (ChangedBy)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;



INSERT INTO Recipes (Title, FileName) VALUES
('Naleśniki', 'nalesniki.md'),
('Spaghetti Bolognese', 'spaghetti.md'),
('Szakszuka', 'szakszuka.md');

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
('Listki bazyliii'),
('Pomidory'),
('Masło klarowane'),
('Oliwa'),
('Słodka papryka'),
('Pieprz cayenne'),
('Gałka muszkatołowa'),
('Kumin'),
('Kolendra'),
('Szczypior');

INSERT INTO RecipeIngredients (RecipeID, IngredientID, Quantity, Unit) VALUES
(1, 1, 1.5, 'szklanki'),
(1, 2, 1.5, 'szklanki'),
(1, 3, 3, 'szt'),
(1, 4, 1, 'szklanka'),
(1, 5, 1, 'łyżka'),
(1, 6, 2, 'szczypty'),
(1, 7, 1, 'łyżka'),
(2, 8, 500, 'g'),
(2, 9, 200, 'g'),
(2, 10, 1, 'l'),
(2, 11, 0.75, 'szklanki'),
(2, 12, 400, 'g'),
(2, 13, 3, 'łyżki'),
(2, 14, 10, 'g'),
(2, 15, 300, 'g'),
(2, 16, 180, 'g'),
(2, 17, 200, 'g'),
(2, 6, 1, 'łyżeczka'),
(2, 18, 1, 'łyżeczka'),
(2, 19, 1, 'łyżeczka'),
(2, 20, 500, 'g'),
(2, 21, 1, 'szt'),
(2, 22, 10, 'szt'),
(3, 23, 500, 'g'),
(3, 3, 3, 'szt'),
(3, 24, 1, 'łyżka'),
(3, 25, 1, 'łyżka'),
(3, 15, 80, 'g'),
(3, 14, 10, 'g'),
(3, 26, 0.33, 'łyżeczki'),
(3, 27, 1, 'szczypta'),
(3, 28, 1, 'szczypta'),
(3, 29, 1, 'szczypta'),
(3, 30, 1, 'szt'),
(3, 31, 1, 'szt');
