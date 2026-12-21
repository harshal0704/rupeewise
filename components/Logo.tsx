import React from 'react';

export const Logo: React.FC<{ size?: number; className?: string }> = ({
  size = 32,
  className = '',
}) => {
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <img
        src="/logo.png"
        alt="RupeeWise Logo"
        className="relative z-10 object-contain"
        style={{ width: size, height: size }}
      />
    </div>
  );
};

export default Logo;
