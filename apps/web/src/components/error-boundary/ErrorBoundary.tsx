import { useState } from 'react';
import { Link, useRouter } from '@tanstack/react-router';
import { Button } from '@ploutizo/ui/components/button';
import { buttonVariants } from '@ploutizo/ui/components/button-variants';
import { Text } from '@ploutizo/ui/components/text';
import type { ErrorComponentProps } from '@tanstack/react-router';

const ART_ERR = ` ███████╗██████╗ ██████╗
 ██╔════╝██╔══██╗██╔══██╗
 █████╗  ██████╔╝██████╔╝
 ██╔══╝  ██╔══██╗██╔══██╗
 ███████╗██║  ██║██║  ██║
 ╚══════╝╚═╝  ╚═╝╚═╝  ╚═╝`;

export const ErrorBoundary = ({ error }: ErrorComponentProps) => {
  const router = useRouter();
  const [showDetails, setShowDetails] = useState(false);
  const devErrorMessage =
    error instanceof Error ? error.message : String(error);
  const devErrorStack = error instanceof Error ? error.stack : undefined;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-6">
      <div className="flex w-full max-w-lg flex-col items-center">
        {/* Art block */}
        <pre
          aria-hidden="true"
          className="mb-6 font-mono text-xs leading-[1.15] text-muted-foreground opacity-40 select-none"
        >
          {ART_ERR}
        </pre>

        {/* Heading + subtext */}
        <div className="mb-8 space-y-2 text-center">
          <Text as="h1" variant="h1">
            Something went wrong
          </Text>
          <Text variant="body-sm" className="text-muted-foreground">
            Ploutizo couldn't open this page. Try again, or go to the dashboard.
          </Text>
        </div>

        {/* Action buttons */}
        <div className="flex justify-center gap-2">
          <Button onClick={() => void router.invalidate()}>Try again</Button>
          <Link
            to="/dashboard"
            className={buttonVariants({ variant: 'outline' })}
          >
            Go to Dashboard
          </Link>
        </div>

        {/* Dev-mode error detail — not rendered in production */}
        {import.meta.env.DEV && (
          <div className="mt-6 space-y-2">
            <p className="font-mono text-xs text-muted-foreground">
              {devErrorMessage}
            </p>
            <Button
              variant="link"
              className="h-auto p-0 font-mono text-xs text-muted-foreground"
              onClick={() => setShowDetails((v) => !v)}
            >
              {showDetails ? 'Hide details' : 'Show details'}
            </Button>
            {showDetails && (
              <pre className="max-h-[200px] overflow-y-auto rounded bg-muted p-3 font-mono text-xs whitespace-pre-wrap text-muted-foreground">
                {devErrorStack}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
