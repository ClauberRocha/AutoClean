import type { Config } from 'tailwindcss'

const tokens = ['background', 'foreground', 'card', 'card-foreground', 'muted', 'muted-foreground', 'accent', 'accent-foreground', 'border', 'ring', 'destructive', 'destructive-foreground', 'primary', 'primary-foreground', 'input', 'secondary', 'secondary-foreground', 'popover', 'popover-foreground']

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: Object.fromEntries(tokens.map(token => [token, `hsl(var(--${token}) / <alpha-value>)`])),
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
    },
  },
} satisfies Config
