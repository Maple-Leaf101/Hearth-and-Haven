# Hearth & Haven — Furniture & Home Decor Store

**Tagline:** Warm pieces for lived-in spaces.

Hearth & Haven is a classroom e-commerce website for furniture and home decor. It is built with **HTML, CSS, and vanilla JavaScript**. The project demonstrates product browsing, search and filters, a shopping cart, account registration and sign-in, simulated checkout, order history, printable receipts, and basic store management.

---

## 1. Demo store manager account

Use this account to demonstrate the **Store Management** section:

| Field | Demo credentials |
|---|---|
| Email | `admin@hearthhaven.demo` |
| Password | `havenadmin` |

### How to sign in as the manager

1. Open the website and select the account icon, or choose **My account** in the footer.
2. Enter the demo manager email and password above.
3. After signing in, choose **Open store management** from the account page. You can also select **Store management** in the footer.

The demo manager account is created automatically by the JavaScript when the website starts if it is not already stored in that browser.

> **Demo account only:** These credentials are included for classroom evaluation. They are not private production credentials and should be changed or removed before any public or real-world deployment.

### Customer account for testing

There is no pre-created customer account. To test the customer shopping experience, open **My account**, use **Create an account**, and register with a test name, email address, and password. Sign in with that account to view its own order history and continue to checkout.

---

## 2. Website features and how to demonstrate them

### A. Homepage and product discovery

- Browse the homepage, room inspiration tiles, featured products, and the hero image carousel.
- Select **Explore our rooms** to scroll to the room categories.
- Select a room tile or category in the navigation to open the Shop page filtered to that category.
- Use the search fields to search by product name, style, material, or other product details.
- Use the category, material, stock, and sorting controls on the Shop page.
- Select a product name to open its details, including its description, product code, options, price, and stock availability.

The catalog contains **36 sample products** across six categories: Living Room, Bedroom, Dining Room, Home Office, Lighting, and Home Decor.

### B. Shopping bag / cart

1. Open the Shop page and add an in-stock product to the bag.
2. Open the bag using the shopping-bag icon in the header.
3. Change quantities, remove an item, or apply a promotion code.
4. The cart recalculates the subtotal, discount, shipping estimate, and total.
5. The website prevents adding quantities above the available stock.

### C. Promotions and delivery rules

| Rule | Current demo behavior |
|---|---|
| `COZY10` | 10% off an eligible customer's first order. The customer must be signed in. |
| `HAVEN500` | ₱500 off when the cart subtotal is ₱4,000 or more. |
| Standard delivery — small parcels | ₱150. Free when the subtotal is **over ₱5,000**. |
| Express delivery — small parcels | ₱300; intended for local/service areas. |
| Bulky furniture delivery | ₱850 furniture delivery. Express is unavailable for bulky items. |
| Store pickup | Free. |
| Cash on Delivery (COD) | Available only when the order total is below ₱15,000. |

At exactly ₱5,000, the small-parcel standard delivery fee is still ₱150 because free shipping starts above ₱5,000. Store pickup remains free.

### D. Checkout and payment simulation

1. Sign in or create a customer account. Checkout requires a signed-in customer.
2. Add products to the cart and select **Continue to checkout**.
3. Enter the recipient and delivery details, then choose a delivery method.
4. Choose a payment option: Cash on Delivery, GCash, Card, or Bank Transfer.
5. Complete the required fields and select **Place order**.
6. The website creates an order reference, records the order in the browser, updates the displayed stock, and shows an order confirmation.

**Payment is simulated, not processed.** The GCash-area QR code contains order information such as the order reference, amount, and delivery choice. It is not an official GCash or QRPh merchant payment QR, does not collect money, and does not verify payment. Card and bank-transfer options record a reference entered for the demo; they do not contact a bank or payment gateway. Use a clearly fictional test reference such as `DEMO123456` when demonstrating these fields. Do not enter real banking or card information.

### E. Customer account and order history

- Register, sign in, and sign out.
- View orders placed by the signed-in customer.
- View the order reference, date, items, total, delivery method, payment method, and status.
- Print a receipt from an order.
- A customer can cancel an order while its status is Pending or Processing; the demo restores the relevant product quantities to its browser-based catalog.

### F. Store management (manager account)

After signing in with the demo manager account, open **Store management** to:

- View catalog and order summary counts.
- Add a product with its details, price, category, material, image URL, and stock.
- Edit or delete a product.
- Adjust product stock quantities.
- View customer orders and update their statuses (Pending, Processing, Shipped, Ready for Pickup, Delivered, or Cancelled).
- Print an order receipt.

---

## 3. Suggested demonstration sequence

For a quick end-to-end demonstration:

1. **Browse as a visitor:** Open a room category, search for an item, inspect product details, and add an in-stock item to the cart.
2. **Create a customer account:** Register a test customer and sign in.
3. **Complete a sample checkout:** Open the cart, continue to checkout, enter fictional contact/address details, choose a delivery option, and select a payment simulation. For GCash/Card/Bank Transfer, use a fictional reference such as `DEMO123456`.
4. **Show the result:** Point out the generated order reference and confirmation, then open **Order history** and print the receipt.
5. **Show manager tools:** Sign out, sign in using the demo manager credentials, open **Store management**, and demonstrate stock editing or updating the sample order status.

---

## 6. Resetting the demo data

The website saves test data in the browser. To start the demonstration from a clean state, clear the site's local storage using the browser's developer tools, then reload the website. This removes saved test accounts, cart contents, orders, newsletter entries, and locally changed product/stock data. The demo manager account and original sample catalog are recreated when the app starts.

Only do this when you are ready to erase the current browser's demonstration data.

---

**Hearth & Haven — Warm pieces for lived-in spaces.**
