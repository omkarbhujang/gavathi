GAVATHI SHETMAL - IMPROVED STATIC WEBSITE
==========================================

Technology kept the same:
- HTML
- CSS
- JavaScript

How to run:
1. Extract this folder.
2. Open index.html in Chrome, or use VS Code Live Server.
3. Keep internet access enabled for the existing online fonts, Font Awesome, Razorpay checkout script, and existing image URLs.

What was improved:
- Modern green / earthy visual theme and cleaner spacing.
- Responsive product grid for mobile and desktop.
- More polished product cards, buttons, search field, FAQ and cart styling.
- Better hover and focus states.
- Back-to-top button.
- Search no-results message.
- Safer rel attributes for new-tab links.
- Improved page title and description; removed the fake Google verification placeholder.
- Existing product catalogue, original images, cart and enquiry/checkout scripts were retained.

Important:
- This is a front-end static website. Existing Razorpay payment flow still requires valid server-side order creation / keys and must be tested before real payments.
- The cart and product catalogue are still based on the original client-side implementation.
- Verify contact details, prices, product stock, image rights, and checkout configuration before publishing.
- This package does not include any private admin backend or database.


ADMIN PANEL
- Open admin.html in the same browser as index.html.
- Demo Login: Username `admin` | Password `Gavathi@2026` (change password inside Settings; legacy PINs are auto-migrated if previously set).
- Includes Dashboard KPIs, Orders & Printable Invoices, Products & Categories CRUD, Inventory & Stock History, Coupons & Bulk Discounts, Customers, Website Content/Banners CMS, and JSON Backup/Restore.
- Data is stored in this browser's Local Storage (`gs-store.js`) and syncs live with index.html in the same browser.
- Note: Client-side Local Storage is for local/demo management and does not sync across separate devices or replace a server-side database for public production traffic.
