import { createFileRoute } from '@tanstack/react-router';
import { meta } from '~/bench/Pages';
import { Bench } from '~/bench/Bench';
export const Route = createFileRoute('/bench')({
  head: () => meta('/bench'),
  component: Bench
});
