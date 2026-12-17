import { createFileRoute } from '@tanstack/react-router';
import { meta, Page } from '~/bench/Pages';
export const Route = createFileRoute('/gallery')({
  head: () => meta('/gallery'),
  component: function PublicPage() {
    return <Page path={'/gallery'} />;
  }
});
