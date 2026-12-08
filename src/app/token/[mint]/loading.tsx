import { GuardScanLoader } from '@/components/ui/LoadingStates';
import { ShinobiBackdrop } from '@/components/ui/ShinobiBackdrop';

export default function TokenReportLoading() {
  return (
    <div className="relative flex min-h-screen w-full flex-col overflow-x-clip bg-bg text-fg">
      <ShinobiBackdrop />
      <div className="relative z-10 h-14 w-full border-b border-border/80 bg-bg/85 backdrop-blur-xl" />
      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
        <GuardScanLoader />
      </main>
    </div>
  );
}
