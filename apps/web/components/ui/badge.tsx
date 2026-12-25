import type * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border-2 border-ink px-2.5 py-0.5 text-[11px] font-bold tracking-tight text-ink transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-primary text-ink',
        secondary: 'bg-peach-soft text-ink',
        peach: 'bg-peach text-ink',
        blue: 'bg-blue-soft text-ink',
        blueStrong: 'bg-blue text-ink',
        oat: 'bg-oat text-ink',
        outline: 'bg-background text-ink',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
