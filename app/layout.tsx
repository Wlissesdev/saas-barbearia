import type { Metadata } from 'next'
import { Inter, Poppins } from 'next/font/google'
import localFont from 'next/font/local'
import './globals.css'
import { Toaster } from '@/components/ui/toaster'
import { AuthProvider } from '@/hooks/use-auth'

const inter = Inter({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
})

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-poppins',
  display: 'swap',
})

const lufga = localFont({
  src: [
    { path: '../public/fonts/Lufga-Regular.woff2', weight: '400', style: 'normal' },
    { path: '../public/fonts/Lufga-Medium.woff2', weight: '500', style: 'normal' },
    { path: '../public/fonts/Lufga-SemiBold.woff2', weight: '600', style: 'normal' },
    { path: '../public/fonts/Lufga-Bold.woff2', weight: '700', style: 'normal' },
  ],
  display: 'swap',
  variable: '--font-lufga',
})

export const metadata: Metadata = {
  title: {
    default: 'TymerBook | Gestão para barbearias',
    template: '%s | TymerBook',
  },
  applicationName: 'TymerBook',
  description:
    'Organize agendamentos, clientes, profissionais e a rotina financeira da sua barbearia em uma única plataforma.',
  metadataBase: new URL('https://saas-barbearia-nine.vercel.app'),
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="pt-BR" className="dark">
      <body className={`${inter.variable} ${poppins.variable} ${lufga.variable} font-lufga bg-background text-foreground antialiased`}>
        <AuthProvider>
          {children}
          <Toaster />
        </AuthProvider>
      </body>
    </html>
  )
}
