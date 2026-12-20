import './globals.css';

export const metadata = {
  title: 'Aroma Biryani & Bombay Spl Chinese Food',
  description: 'Order biryani, Chinese, rice, noodles and fast food from Aroma Biryani.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
