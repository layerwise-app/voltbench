import { createFileRoute } from '@tanstack/react-router';
import { meta, Page } from '~/bench/Pages';
export const Route = createFileRoute('/about')({
  head: () => meta('/about'),
  component: function PublicPage() {
    return <Page path={'/about'} />;
  }
});
