
import { ReactNode } from "react";

interface PageContainerProps {
  children: ReactNode;
  className?: string;
}

export default function PageContainer({
  children,
  className = "",
}: PageContainerProps) {
  return (
    <div
      className={`flex flex-col w-6/7 grow mx-auto px-4 py-6 gap-6 ${className}`}
    >
      {children}
    </div>
  );
}
