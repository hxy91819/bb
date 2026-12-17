import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";
import { ActivityMotion } from "@bb/shared-ui/activity-motion";
import { Button } from "@bb/shared-ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@bb/shared-ui/dialog";
import { Icon } from "@bb/shared-ui/icon";
import { callPluginRpc } from "@/lib/plugin-sdk-hooks";
import { recheckHostProviderStates } from "@/hooks/queries/host-provider-state-queries";
import {
  invalidateSystemExecutionOptions,
  invalidateSystemProviders,
  restartSystemProviderStatesLoad,
  retryAuthRequiredExecutionOptions,
} from "@/hooks/cache-owners/system-cache-effects";

const ACP_PLUGIN_ID = "provider-acp";
const POLL_INTERVAL_MS = 1_500;
const AUTH_POPUP_NAME = "bb-acp-auth";
const AUTH_POPUP_FEATURES = "popup=yes,width=560,height=720";

const authMethodSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().nullable(),
});

const inspectResultSchema = z.object({
  reachable: z.boolean(),
  authenticated: z.boolean().nullable(),
  accountLabel: z.string().nullable(),
  methods: z.array(authMethodSchema),
  error: z.string().nullable(),
});

const authStatusSchema = z.object({
  authSessionId: z.string().min(1),
  status: z.enum(["pending", "succeeded", "failed"]),
  authUrl: z.string().nullable(),
  accountLabel: z.string().nullable(),
  error: z.string().nullable(),
});

type AuthMethod = z.infer<typeof authMethodSchema>;
type AuthStatus = z.infer<typeof authStatusSchema>;

interface AcpAuthDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  providerId: string;
  displayName: string;
  hostId: string;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function cancelSessionRpc(authSessionId: string, hostId: string): void {
  void callPluginRpc(fetch, ACP_PLUGIN_ID, "cancelProviderAuth", {
    authSessionId,
    hostId,
  }).catch(() => undefined);
}

function openAuthPopup(url: string, loadingTitle?: string): Window | null {
  try {
    const popup = window.open(url, AUTH_POPUP_NAME, AUTH_POPUP_FEATURES);
    if (popup && url === "about:blank") {
      popup.document.title = loadingTitle ?? "Signing in…";
      if (popup.document.body) {
        popup.document.body.style.fontFamily = "system-ui, sans-serif";
        popup.document.body.style.display = "flex";
        popup.document.body.style.alignItems = "center";
        popup.document.body.style.justifyContent = "center";
        popup.document.body.style.minHeight = "100vh";
        popup.document.body.style.margin = "0";
        popup.document.body.style.color = "#555";
        popup.document.body.textContent = "Opening sign-in page…";
      }
    }
    return popup;
  } catch {
    return null;
  }
}

function navigateAuthPopup(popup: Window | null, url: string): boolean {
  if (!popup || popup.closed) return false;
  try {
    popup.location.replace(url);
    popup.focus();
    return true;
  } catch {
    return false;
  }
}

function closeAuthPopup(popup: Window | null): void {
  if (!popup || popup.closed) return;
  try {
    popup.close();
  } catch {
    return;
  }
}

function focusCurrentWindow(): void {
  try {
    window.focus();
  } catch {
    return;
  }
}

function AcpAuthDialogBody({
  onClose,
  providerId,
  displayName,
  hostId,
}: {
  onClose: () => void;
  providerId: string;
  displayName: string;
  hostId: string;
}) {
  const queryClient = useQueryClient();
  const [inspecting, setInspecting] = useState(true);
  const [methods, setMethods] = useState<AuthMethod[]>([]);
  const [selectedMethod, setSelectedMethod] = useState<AuthMethod | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [checkingNow, setCheckingNow] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const activeSessionRef = useRef<string | null>(null);
  const authPopupRef = useRef<Window | null>(null);
  const openedAuthUrlRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  const closeManagedPopup = useCallback(() => {
    closeAuthPopup(authPopupRef.current);
    authPopupRef.current = null;
  }, []);

  const cancelActiveSession = useCallback(() => {
    closeManagedPopup();
    openedAuthUrlRef.current = null;
    const sessionId = activeSessionRef.current;
    activeSessionRef.current = null;
    if (sessionId !== null) {
      cancelSessionRpc(sessionId, hostId);
    }
  }, [closeManagedPopup, hostId]);

  const completeSignIn = useCallback(
    async (accountLabel: string | null) => {
      activeSessionRef.current = null;
      openedAuthUrlRef.current = null;
      closeManagedPopup();
      focusCurrentWindow();
      setFinishing(true);
      await Promise.all([
        recheckHostProviderStates({
          queryClient,
          hostId,
          providerIds: [providerId],
        }),
        invalidateSystemProviders({ queryClient }),
        restartSystemProviderStatesLoad({ queryClient, hostId }),
        invalidateSystemExecutionOptions({ queryClient, hostId }),
      ]);
      retryAuthRequiredExecutionOptions({ queryClient, providerId });
      toast.success(
        accountLabel
          ? `Signed in to ${displayName} (${accountLabel})`
          : `Signed in to ${displayName}`,
      );
      if (mountedRef.current) {
        onClose();
      }
    },
    [closeManagedPopup, displayName, hostId, onClose, providerId, queryClient],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      closeAuthPopup(authPopupRef.current);
      authPopupRef.current = null;
      openedAuthUrlRef.current = null;
      const sessionId = activeSessionRef.current;
      activeSessionRef.current = null;
      if (sessionId !== null) {
        cancelSessionRpc(sessionId, hostId);
      }
    };
  }, [hostId]);

  useEffect(() => {
    let cancelled = false;
    void callPluginRpc(fetch, ACP_PLUGIN_ID, "inspectProviderAuth", {
      providerId,
      hostId,
    })
      .then((raw) => {
        if (cancelled) return;
        const inspected = inspectResultSchema.parse(raw);
        if (!inspected.reachable) {
          setError(inspected.error ?? `Could not reach ${displayName}.`);
          return;
        }
        if (inspected.authenticated === true) {
          void completeSignIn(inspected.accountLabel);
          return;
        }
        setMethods(inspected.methods);
        if (inspected.methods.length === 0) {
          setError(
            `${displayName} did not advertise any interactive sign-in methods.`,
          );
        }
      })
      .catch((inspectError: unknown) => {
        if (cancelled) return;
        setError(errorMessage(inspectError));
      })
      .finally(() => {
        if (!cancelled) setInspecting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [completeSignIn, displayName, hostId, providerId]);

  const pendingSessionId =
    authStatus?.status === "pending" ? authStatus.authSessionId : null;

  useEffect(() => {
    if (pendingSessionId === null) return;
    let cancelled = false;
    let inFlight = false;

    const pollNow = () => {
      if (
        cancelled ||
        inFlight ||
        activeSessionRef.current !== pendingSessionId
      ) {
        return;
      }
      inFlight = true;
      void callPluginRpc(fetch, ACP_PLUGIN_ID, "pollProviderAuth", {
        authSessionId: pendingSessionId,
        hostId,
      })
        .then((raw) => {
          if (cancelled || activeSessionRef.current !== pendingSessionId) {
            return;
          }
          const next = authStatusSchema.parse(raw);
          setAuthStatus(next);
          if (next.authUrl && next.authUrl !== openedAuthUrlRef.current) {
            openedAuthUrlRef.current = next.authUrl;
            if (!navigateAuthPopup(authPopupRef.current, next.authUrl)) {
              authPopupRef.current = null;
            }
          }
          if (next.status === "succeeded") {
            void completeSignIn(next.accountLabel);
            return;
          }
          if (next.status === "failed") {
            closeManagedPopup();
            activeSessionRef.current = null;
            setError(next.error ?? `Could not sign in to ${displayName}.`);
          }
        })
        .catch((pollError: unknown) => {
          if (cancelled || activeSessionRef.current !== pendingSessionId) {
            return;
          }
          closeManagedPopup();
          activeSessionRef.current = null;
          setError(errorMessage(pollError));
        })
        .finally(() => {
          inFlight = false;
        });
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "hidden") return;
      pollNow();
    };

    const intervalId = window.setInterval(pollNow, POLL_INTERVAL_MS);
    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [
    closeManagedPopup,
    completeSignIn,
    displayName,
    hostId,
    pendingSessionId,
  ]);

  const handleStartMethod = useCallback(
    (method: AuthMethod) => {
      cancelActiveSession();
      setSelectedMethod(method);
      setStarting(true);
      setError(null);
      setAuthStatus(null);
      setCopiedUrl(false);
      authPopupRef.current = openAuthPopup(
        "about:blank",
        `Sign in to ${displayName}`,
      );
      void callPluginRpc(fetch, ACP_PLUGIN_ID, "startProviderAuth", {
        providerId,
        methodId: method.id,
        hostId,
        suppressBrowserOpen: true,
      })
        .then((raw) => {
          if (!mountedRef.current) {
            closeManagedPopup();
            return;
          }
          const next = authStatusSchema.parse(raw);
          if (next.status === "succeeded") {
            setAuthStatus(next);
            void completeSignIn(next.accountLabel);
            return;
          }
          if (next.status === "failed") {
            closeManagedPopup();
            setAuthStatus(next);
            setError(next.error ?? `Could not sign in to ${displayName}.`);
            return;
          }
          activeSessionRef.current = next.authSessionId;
          setAuthStatus(next);
          if (next.authUrl) {
            openedAuthUrlRef.current = next.authUrl;
            if (!navigateAuthPopup(authPopupRef.current, next.authUrl)) {
              authPopupRef.current = null;
            }
          }
        })
        .catch((startError: unknown) => {
          closeManagedPopup();
          if (!mountedRef.current) return;
          setError(errorMessage(startError));
        })
        .finally(() => {
          if (mountedRef.current) setStarting(false);
        });
    },
    [
      cancelActiveSession,
      closeManagedPopup,
      completeSignIn,
      displayName,
      hostId,
      providerId,
    ],
  );

  const handleOpenSignInPage = useCallback(() => {
    const url = authStatus?.authUrl;
    if (!url) return;
    openedAuthUrlRef.current = url;
    if (navigateAuthPopup(authPopupRef.current, url)) {
      return;
    }
    const popup = openAuthPopup(url);
    if (popup !== null) {
      authPopupRef.current = popup;
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }, [authStatus?.authUrl]);

  const handleCheckStatusNow = useCallback(() => {
    if (checkingNow || finishing) return;
    setCheckingNow(true);
    setError(null);
    const sessionId = activeSessionRef.current;
    const pollPromise =
      sessionId !== null
        ? callPluginRpc(fetch, ACP_PLUGIN_ID, "pollProviderAuth", {
            authSessionId: sessionId,
            hostId,
          })
            .then((raw) => authStatusSchema.parse(raw))
            .catch(() => null)
        : Promise.resolve(null);

    void pollPromise
      .then((polled) => {
        if (!mountedRef.current) return;
        if (polled?.status === "succeeded") {
          setAuthStatus(polled);
          void completeSignIn(polled.accountLabel);
          return;
        }
        return callPluginRpc(fetch, ACP_PLUGIN_ID, "inspectProviderAuth", {
          providerId,
          hostId,
        }).then((raw) => {
          if (!mountedRef.current) return;
          const inspected = inspectResultSchema.parse(raw);
          if (inspected.reachable && inspected.authenticated === true) {
            const currentSession = activeSessionRef.current;
            activeSessionRef.current = null;
            if (currentSession !== null) {
              cancelSessionRpc(currentSession, hostId);
            }
            void completeSignIn(inspected.accountLabel);
            return;
          }
          toast.message(
            `Still waiting for ${displayName} sign-in confirmation…`,
          );
        });
      })
      .catch((checkError: unknown) => {
        if (!mountedRef.current) return;
        setError(errorMessage(checkError));
      })
      .finally(() => {
        if (mountedRef.current) setCheckingNow(false);
      });
  }, [checkingNow, completeSignIn, displayName, finishing, hostId, providerId]);

  const handleCopyAuthUrl = useCallback(() => {
    const url = authStatus?.authUrl;
    if (!url) return;
    void navigator.clipboard.writeText(url).then(() => {
      setCopiedUrl(true);
      window.setTimeout(() => {
        if (mountedRef.current) setCopiedUrl(false);
      }, 2_000);
    });
  }, [authStatus?.authUrl]);

  const isPending = starting || finishing || authStatus?.status === "pending";

  return (
    <div className="flex flex-col gap-3">
      {inspecting ? (
        <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
          <ActivityMotion motion="spin" icon="Spinner" />
          <span>Checking sign-in methods…</span>
        </div>
      ) : null}

      {!inspecting && !isPending && methods.length > 0 ? (
        <div className="flex flex-col gap-2">
          {methods.map((method) => (
            <Button
              key={method.id}
              type="button"
              variant="outline"
              className="h-auto justify-between px-3 py-2.5 text-left"
              onClick={() => handleStartMethod(method)}
            >
              <span className="flex min-w-0 flex-col">
                <span className="text-sm font-medium text-foreground">
                  {method.name}
                </span>
                {method.description ? (
                  <span className="text-xs text-muted-foreground">
                    {method.description}
                  </span>
                ) : null}
              </span>
              <Icon
                name="ChevronRight"
                className="size-4 shrink-0 text-muted-foreground"
              />
            </Button>
          ))}
        </div>
      ) : null}

      {isPending ? (
        <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/40 p-3">
          <div className="flex items-center gap-2 text-xs font-medium text-foreground">
            <ActivityMotion motion="spin" icon="Spinner" />
            <span>
              {finishing
                ? `Finishing ${displayName} sign-in…`
                : `Waiting for ${selectedMethod?.name ?? displayName} sign-in…`}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Complete authorization in the sign-in window. Once {displayName}{" "}
            confirms your session, the pop-up will close and return you to bb
            automatically.
          </p>
          {authStatus?.authUrl ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                className="h-8"
                onClick={handleOpenSignInPage}
              >
                Open sign-in page
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8"
                onClick={handleCopyAuthUrl}
              >
                {copiedUrl ? "Copied" : "Copy link"}
              </Button>
            </div>
          ) : null}
          {!finishing ? (
            <div className="flex items-center justify-between gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                disabled={checkingNow}
                onClick={handleCheckStatusNow}
              >
                {checkingNow ? "Checking…" : "I've signed in"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 text-xs"
                onClick={() => {
                  cancelActiveSession();
                  setAuthStatus(null);
                  setSelectedMethod(null);
                }}
              >
                Choose another method
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          {error}
        </div>
      ) : null}
    </div>
  );
}

export function AcpAuthDialog({
  open,
  onOpenChange,
  providerId,
  displayName,
  hostId,
}: AcpAuthDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Sign in to {displayName}</DialogTitle>
          <DialogDescription>
            Choose a sign-in method to authenticate {displayName} on this
            machine.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <AcpAuthDialogBody
            onClose={() => onOpenChange(false)}
            providerId={providerId}
            displayName={displayName}
            hostId={hostId}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
