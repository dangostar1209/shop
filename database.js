import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_DIR = dirname(fileURLToPath(import.meta.url));

function readLegacyOrders(filePath) {
  try {
    const orders = JSON.parse(readFileSync(filePath, "utf8"));
    if (!Array.isArray(orders)) {
      throw new Error("기존 주문 데이터 형식이 올바르지 않습니다.");
    }
    return orders;
  } catch (error) {
    if (error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

function importLegacyOrders(database, ordersFile) {
  const orders = readLegacyOrders(ordersFile);
  const insertOrder = database.prepare(`
    INSERT OR IGNORE INTO orders (
      id, user_id, created_at, customer_name, customer_phone, customer_address,
      payment_method, subtotal, shipping, payable, status
    ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertItem = database.prepare(`
    INSERT OR IGNORE INTO order_items (
      order_id, product_id, name, unit_price, quantity, line_total
    ) VALUES (?, ?, ?, ?, ?, ?)
  `);

  database.exec("BEGIN");
  try {
    for (const order of orders) {
      if (
        !order ||
        typeof order.id !== "string" ||
        typeof order.createdAt !== "string" ||
        !order.customer ||
        !Array.isArray(order.items) ||
        !order.totals
      ) {
        throw new Error("기존 주문 데이터에 필요한 정보가 없습니다.");
      }

      const saved = insertOrder.run(
        order.id,
        order.createdAt,
        order.customer.name,
        order.customer.phone,
        order.customer.address,
        order.paymentMethod ?? "확인 필요",
        order.totals.subtotal,
        order.totals.shipping,
        order.totals.payable,
        "기존 주문 (계정 연결 없음)",
      );
      if (saved.changes === 0) {
        continue;
      }

      for (const item of order.items) {
        insertItem.run(
          order.id,
          item.productId,
          item.name,
          item.unitPrice,
          item.quantity,
          item.lineTotal,
        );
      }
    }
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

function migrateOrderItemColors(database) {
  const columns = database.prepare("PRAGMA table_info(order_items)").all();
  if (columns.some((column) => column.name === "color")) {
    return;
  }

  database.exec("BEGIN IMMEDIATE");
  try {
    database.exec(`
      CREATE TABLE order_items_with_color (
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        product_id TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL,
        unit_price INTEGER NOT NULL,
        quantity INTEGER NOT NULL,
        line_total INTEGER NOT NULL,
        PRIMARY KEY (order_id, product_id, color)
      );
      INSERT INTO order_items_with_color (
        order_id, product_id, color, name, unit_price, quantity, line_total
      )
      SELECT order_id, product_id, '', name, unit_price, quantity, line_total
      FROM order_items;
      DROP TABLE order_items;
      ALTER TABLE order_items_with_color RENAME TO order_items;
    `);
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

export function createDatabase({
  databaseFile = resolve(ROOT_DIR, "data", "shop.sqlite"),
  legacyOrdersFile = resolve(ROOT_DIR, "data", "orders.json"),
} = {}) {
  mkdirSync(dirname(databaseFile), { recursive: true });
  const database = new DatabaseSync(databaseFile);
  database.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL COLLATE NOCASE UNIQUE,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      customer_address TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      subtotal INTEGER NOT NULL,
      shipping INTEGER NOT NULL,
      payable INTEGER NOT NULL,
      status TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS orders_user_created
      ON orders(user_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS order_items (
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      unit_price INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      line_total INTEGER NOT NULL,
      PRIMARY KEY (order_id, product_id, color)
    );
    CREATE TABLE IF NOT EXISTS favorites (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, product_id)
    );
    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (user_id, product_id)
    );
    CREATE INDEX IF NOT EXISTS reviews_product_created
      ON reviews(product_id, created_at DESC);
  `);

  migrateOrderItemColors(database);
  importLegacyOrders(database, legacyOrdersFile);
  return database;
}
