import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AuraGen - Self-Healing Generative UI via Cognitive Load',
  description:
    'An adaptive application form that detects when a user is struggling and opens AI-generated, step-by-step help for that field.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen text-slate-900 bg-slate-50">
        {children}
      </body>
    </html>
  );
}

