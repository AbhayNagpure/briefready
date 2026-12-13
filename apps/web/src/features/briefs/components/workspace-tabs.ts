export type WorkspaceTabKey = 'ArrowLeft' | 'ArrowRight' | 'End' | 'Home';

export const nextWorkspaceTabIndex = (
  currentIndex: number,
  key: WorkspaceTabKey,
  tabCount: number,
): number => {
  if (tabCount <= 0) {
    return currentIndex;
  }

  switch (key) {
    case 'ArrowLeft':
      return (currentIndex - 1 + tabCount) % tabCount;
    case 'ArrowRight':
      return (currentIndex + 1) % tabCount;
    case 'Home':
      return 0;
    case 'End':
      return tabCount - 1;
  }
};
