import type * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-2xl border-2 border-ink text-sm font-bold text-ink transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-cream disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-primary text-ink neo-shadow-md neo-press-sm hover:bg-primary/95',
        secondary: 'bg-peach-soft text-ink neo-shadow-sm neo-press-sm hover:bg-peach',
        outline: 'bg-background text-ink neo-shadow-sm neo-press-sm hover:bg-oat/60',
        blue: 'bg-blue-soft text-ink neo-shadow-sm neo-press-sm hover:bg-blue',
        ghost: 'border-transparent shadow-none hover:border-ink hover:bg-oat/60',
        destructive: 'bg-peach text-ink neo-shadow-sm neo-press-sm hover:bg-peach-soft',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-8 rounded-xl px-3 text-xs',
        lg: 'h-12 rounded-2xl px-6 text-base',
        icon: 'h-8 w-8 rounded-xl',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
