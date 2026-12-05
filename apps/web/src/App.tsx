import { FileText } from 'lucide-react';

function App() {
  return (
    <main className="min-h-screen bg-background px-6 py-8 text-foreground sm:px-8 sm:py-10">
      <div className="mx-auto w-full max-w-5xl">
        <header className="flex items-center gap-2 border-b border-border pb-5">
          <FileText
            aria-hidden="true"
            className="size-4 text-text-muted"
            strokeWidth={1.5}
          />
          <h1 className="text-lg font-medium leading-none">BriefReady</h1>
        </header>
      </div>
    </main>
  );
}

export default App;
