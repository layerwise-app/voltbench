import { createFileRoute } from '@tanstack/react-router';
import { meta, Page } from '~/bench/Pages';
export const Route = createFileRoute('/parts')({
  head: () => meta('/parts'),
  component: function PublicPage() {
    return <Page path={'/parts'} />;
  }
});
