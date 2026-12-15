import { useEffect, useState } from 'react'
import { Outlet } from 'react-router-dom'
import { Moon, Sun } from 'lucide-react'
import { Sidebar } from './Sidebar'

export function Layout() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('theme') === 'light' ? 'light' : 'dark'
    }
    return 'dark'
  })

  useEffect(() => {
    const root = document.documentElement
    if (theme === 'light') {
      root.classList.add('light')
    } else {
      root.classList.remove('light')
    }
    localStorage.setItem('theme', theme)
  }, [theme])

  return (
    <div className="flex h-screen overflow-hidden bg-[#0d1117]">
      <Sidebar />
      <main className="flex-1 overflow-y-auto">
        <div className="flex items-center justify-end border-b border-[#2d3748] bg-[#161b27] px-6 py-2.5">
          <button
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            aria-label="Toggle theme"
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="flex items-center gap-1.5 rounded-lg border border-[#2d3748] bg-[#1e2433] px-3 py-1.5 text-xs font-medium text-[#e2e8f0] transition-colors hover:border-[#8b5cf6]"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-400" />
                <span>Light Mode</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-[#8b5cf6]" />
                <span>Dark Mode</span>
              </>
            )}
          </button>
        </div>
        <div className="min-h-full p-6">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
