import type * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const cardVariants = cva('rounded-[20px] border-2 border-ink text-card-foreground neo-shadow', {
  variants: {
    tone: {
      canvas: 'bg-background',
      cream: 'bg-cream',
      peach: 'bg-peach-soft',
      blue: 'bg-blue-soft',
      oat: 'bg-oat',
    },
  },
  defaultVariants: {
    tone: 'canvas',
  },
});

export interface CardProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof cardVariants> {}

export function Card({ className, tone, ...props }: CardProps) {
  return <div className={cn(cardVariants({ tone }), className)} {...props} />;
}
