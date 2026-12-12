"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.metadata = void 0;
exports.default = RootLayout;
const google_1 = require("next/font/google");
require("./globals.css");
const inter = (0, google_1.Inter)({
    subsets: ['latin'],
    variable: '--font-inter',
    display: 'swap',
});
const plusJakarta = (0, google_1.Plus_Jakarta_Sans)({
    subsets: ['latin'],
    variable: '--font-jakarta',
    weight: ['500', '600', '700', '800'],
    display: 'swap',
});
exports.metadata = {
    title: 'Dine-In QR Table Ordering',
    description: 'Scan, browse menu, order, and pay at the counter.',
};
function RootLayout({ children, }) {
    return (<html lang="en" className={`${inter.variable} ${plusJakarta.variable}`}>
      <head>
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200"/>
      </head>
      <body className="bg-background text-on-background font-sans antialiased min-h-screen selection:bg-primary-fixed selection:text-on-primary-fixed">
        {children}
      </body>
    </html>);
}
//# sourceMappingURL=layout.js.map