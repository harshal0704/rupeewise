import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export const OfflineBanner: React.FC = () => {
  const [offline, setOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const goOnline = () => setOffline(false);
    const goOffline = () => setOffline(true);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      className="sticky top-0 z-[118] flex items-center justify-center gap-2 border-b border-warning/30 bg-warning/15 px-4 py-2 text-[11px] font-semibold text-warning backdrop-blur-md"
    >
      <WifiOff size={13} />
      You&apos;re offline — cached market data and your saved screens remain available.
    </div>
  );
};

export default OfflineBanner;
