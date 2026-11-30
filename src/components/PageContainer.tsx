import { ReactNode } from "react";
import classNames from "classnames";

interface PageContainerProps {
  children: ReactNode;
  className?: string;
}

export default function PageContainer({
  children,
  className,
}: PageContainerProps) {
  return (
    <div
      className={classNames(
        "flex flex-col w-6/7 grow mx-auto px-4 py-6 gap-6",
        className
      )}
    >
      {children}
    </div>
  );
}
