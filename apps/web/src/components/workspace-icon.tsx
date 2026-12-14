const paths = {
  agents: 'M7 8V6a5 5 0 0 1 10 0v2M4 8h16v12H4z M9 13h.01M15 13h.01M9 17h6',
  dashboard: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  settings: 'M4 7h16M4 17h16M8 4v6m8 4v6',
  shield: 'M12 22c5-2 8-5 8-10V5l-8-3-8 3v7c0 5 3 8 8 10z M9 12l2 2 4-4',
  chevron: 'm9 6 6 6-6 6',
  chat: 'M4 4h16v12H9l-5 4z M8 9h8m-8 3h5',
  calendar: 'M4 6h16v14H4z M4 10h16M8 4v4m8-4v4',
  check: 'm5 12 4 4L19 6',
};

export function WorkspaceIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
