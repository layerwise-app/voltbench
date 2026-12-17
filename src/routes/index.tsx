import { createFileRoute } from '@tanstack/react-router';
import { meta } from '~/bench/Pages';
import { Bench, welcomed } from '~/bench/Bench';
export const Route = createFileRoute('/')({
  head: () => {
    const m = meta('/');
    return {
      ...m,
      // Hide the server-rendered welcome card before paint once dismissed.
      scripts: [
        ...m.scripts,
        {
          children: `try{localStorage.getItem('${welcomed}')&&document.documentElement.classList.add('welcomed')}catch(e){}`
        }
      ]
    };
  },
  component: Bench
});
