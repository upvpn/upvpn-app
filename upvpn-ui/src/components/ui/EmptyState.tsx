import { ReactNode } from "react";

type Props = {
  icon?: ReactNode;
  title: string;
  message?: ReactNode;
  // what can be done about it
  children?: ReactNode;
};

// in place of a list: while there is nothing to list, or it could not be loaded
function EmptyState({ icon, title, message, children }: Props) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      {icon !== undefined && <div className="mb-1 text-fg-3">{icon}</div>}
      <div className="font-semibold">{title}</div>
      {message !== undefined && (
        <p className="max-w-[280px] text-sm text-fg-2">{message}</p>
      )}
      {children !== undefined && <div className="mt-2">{children}</div>}
    </div>
  );
}

export default EmptyState;
