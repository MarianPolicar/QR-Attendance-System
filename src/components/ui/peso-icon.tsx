import React from 'react';
import { cn } from '@/lib/utils';

interface PesoIconProps {
  className?: string;
}

export const PesoIcon: React.FC<PesoIconProps> = ({ className }) => {
  return (
    <div 
      className={cn(
        "inline-flex items-center justify-center font-bold",
        className
      )}
      style={{ 
        fontFamily: 'Arial, sans-serif',
        lineHeight: 1
      }}
    >
      ₱
    </div>
  );
};
