/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    container: {
      center: true,
      padding: '2rem',
      screens: { '2xl': '1400px' },
    },
    extend: {
      fontFamily: {
        sans: ['boschsans', '"PingFang SC"', '"Hiragino Sans GB"', '"Noto Sans SC"', '"Microsoft YaHei"', 'sans-serif'],
        secondary: ['Georgia', '"Times New Roman"', 'serif'],
        serif: ['Georgia', '"Times New Roman"', 'serif'],
      },
      fontSize: {
        xs: ['var(--font-size-xs)', { lineHeight: 'var(--line-height-xs)' }],
        sm: ['var(--font-size-sm)', { lineHeight: 'var(--line-height-sm)' }],
        base: ['var(--font-size-base)', { lineHeight: 'var(--line-height-md)' }],
        md: ['var(--font-size-md)', { lineHeight: 'var(--line-height-lg)' }],
        lg: ['var(--font-size-lg)', { lineHeight: 'var(--line-height-xl)' }],
      },
      spacing: {
        xs: 'var(--spacing-xs)',
        sm: 'var(--spacing-sm)',
        md: 'var(--spacing-md)',
        lg: 'var(--spacing-lg)',
        xl: 'var(--spacing-xl)',
      },
      gap: {
        xs: 'var(--gap-xs)',
        sm: 'var(--gap-sm)',
        md: 'var(--gap-md)',
      },
      boxShadow: {
        '2': '0 0 0 1px hsl(var(--border)), 0 2px 8px rgba(0,0,0,0.15)',
      },
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        success: {
          DEFAULT: 'hsl(var(--success))',
        },
        warning: {
          DEFAULT: 'hsl(var(--warning))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        brand: {
          DEFAULT: 'hsl(var(--brand))',
          foreground: 'hsl(var(--brand-foreground))',
        },
        sidebar: {
          DEFAULT: 'var(--color-bg-sidebar)',
          icon: 'var(--color-bg-sidebar-icon)',
          active: 'var(--color-bg-active)',
          hover: 'var(--color-bg-hover)',
          highlight: 'var(--color-bg-highlight)',
          'nav-active': 'var(--color-nav-active)',
          'nav-hover': 'var(--color-nav-hover)',
        },
        message: {
          user: 'var(--color-bg-message-user)',
          ai: 'var(--color-bg-message-ai)',
        },
        tag: {
          DEFAULT: 'var(--color-bg-tag)',
          foreground: 'var(--color-text-tag)',
        },
        avatar: {
          DEFAULT: 'var(--color-bg-avatar)',
        },
        'on-dark': 'var(--color-text-on-dark)',
        link: 'var(--color-text-link)',
      },
      borderRadius: {
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        pill: 'var(--radius-pill)',
        full: 'var(--radius-circle)',
        xl: 'var(--radius-lg)',
        '2xl': 'var(--radius-lg)',
      },
      keyframes: {
        'brand-orbit': {
          to: { transform: 'rotate(360deg)' },
        },
        'brand-pulse': {
          '0%, 100%': { opacity: '0.72', transform: 'scale(0.96)' },
          '50%': { opacity: '1', transform: 'scale(1)' },
        },
      },
      animation: {
        'brand-orbit': 'brand-orbit 1s linear infinite',
        'brand-pulse': 'brand-pulse 1.8s ease-in-out infinite',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
};
