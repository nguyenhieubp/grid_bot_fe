import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Antigravity No-Candle Grid Bot | Base L2 Trading Dashboard',
  description: 'Hệ thống giao dịch tự động rải lưới tần suất cao hệ "No-Candle" cho cặp WBTC/USDC trên mạng Base L2',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body id="root-app-layout">
        {children}
      </body>
    </html>
  );
}

