import { navigatePage } from "@/lib/page-start";
import type {
  AccessCredential,
  AccessPairing,
  SetRequireSignInResponse,
} from "@bb/sdk/browser";
import { ACCESS_SIGN_IN_THIS_DEVICE_FIRST_ERROR_CODE } from "@bb/server-contract";
import { Button } from "@bb/shared-ui/button";
import { Icon } from "@bb/shared-ui/icon";
import { createAppI18n } from "@/lib/i18n/create-namespace";
import { Pill } from "@bb/shared-ui/pill";
import { Switch } from "@bb/shared-ui/switch";
import { cn } from "@bb/shared-ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { pairingLink } from "@/components/access/pairing-code";
import { redeemPairingCode } from "@/components/access/redeem-pairing";
import { CopyButton } from "@/components/ui/copy-button";
import {
  SettingsRow,
  SettingsRowList,
  SettingsSection,
  SettingsWithControl,
} from "@bb/shared-ui/settings-section";
import { getHttpErrorMessage, asHttpError } from "@/lib/http-error";
import { formatRelativeTime } from "@/lib/relative-time";
import {
  accessCredentialsQueryKey,
  invalidateAccessCredentials,
} from "@/hooks/cache-owners/access-credentials-cache-owner";
import { writeCachedRequireSignIn } from "@/hooks/cache-owners/system-config-cache-owner";
import { useSystemConfig } from "@/hooks/queries/system-queries";
import { getBbDesktopInfo } from "@/lib/bb-desktop";
import { sdk } from "@/lib/sdk";

const devicesSettingsI18n = createAppI18n(
  "components-settings-devices-settings-section",
  {
    en: {
      requestFailed: "Request failed.",
      qrAlt: "QR code to sign another device in",
      expiredPrompt:
        "Get a new code, then scan it or enter it on the other device.",
      enterCodePrompt: "Enter this code on the other device's sign-in screen.",
      scanOrEnterPrompt:
        "Scan this on the other device, or enter the code on its sign-in screen.",
      pairingCodeAria: "Pairing code",
      copyPairingCode: "Copy pairing code",
      codeExpired: "Code expired",
      makingCode: "Making a code…",
      getNewCode: "Get a new code",
      codeExpiresIn: "Code expires in {time}",
      oneTimeNote:
        "This code works once. Revoke a device below to sign it out.",
      thisDevicePill: "This device",
      usedAgo: "used {time}",
      signOut: "Sign out",
      revoke: "Revoke",
      noteParagraph1:
        "Turn on Require sign-in before you open bb to other devices through the Local network route, Tailscale or a proxy. This computer never has to sign in.",
      noteParagraph2:
        "While it's on, older mobile apps connect only through bb connect, and plugins that call bb's API directly are refused until they're updated.",
      changeRequireError: "Could not change whether bb requires sign-in.",
      makeCodeError: "Could not make a pairing code.",
      revokeError: "Could not revoke that device.",
      signInSection: "Sign-in",
      requireSignInLabel: "Require sign-in",
      requireSignInOnDesc: "Other devices sign in once with a pairing code.",
      requireSignInOffDesc: "Off: anyone who can reach bb gets full access.",
      signInAnotherLabel: "Sign in another device",
      signInAnotherDesc: "A one-time code, valid for 10 minutes.",
      getACode: "Get a code",
      done: "Done",
      signedInDevicesSection: "Signed-in devices",
      revokeTakesEffectNote: "Revoking takes effect once sign-in is required.",
      loading: "Loading…",
      noOtherDevices: "No other devices are signed in.",
    },
    "zh-CN": {
      requestFailed: "请求失败。",
      qrAlt: "用于其他设备扫码登录的二维码",
      expiredPrompt: "请先获取新的配对码，然后在另一台设备上扫码或输入该代码。",
      enterCodePrompt: "请在另一台设备的登录界面输入此配对码。",
      scanOrEnterPrompt:
        "在另一台设备上扫描此二维码，或在其登录界面输入配对码。",
      pairingCodeAria: "配对码",
      copyPairingCode: "复制配对码",
      codeExpired: "配对码已过期",
      makingCode: "正在生成配对码…",
      getNewCode: "重新获取配对码",
      codeExpiresIn: "配对码将在 {time} 后过期",
      oneTimeNote: "此配对码仅可使用一次。在下方撤销设备即可使其退出登录。",
      thisDevicePill: "当前设备",
      usedAgo: "{time}使用过",
      signOut: "退出登录",
      revoke: "撤销访问",
      noteParagraph1:
        "在通过局域网路由、Tailscale 或反向代理向其他设备开放 bb 前，请先开启“要求登录”。当前运行服务端的电脑无需登录。",
      noteParagraph2:
        "开启期间，旧版移动应用仅可通过 bb connect 连接；直接调用 bb API 的旧版插件需升级后才可访问。",
      changeRequireError: "无法更改是否要求设备登录。",
      makeCodeError: "无法生成配对码。",
      revokeError: "无法撤销该设备。",
      signInSection: "登录鉴权",
      requireSignInLabel: "要求登录",
      requireSignInOnDesc: "其他设备首次访问时需使用配对码登录一次。",
      requireSignInOffDesc:
        "已关闭：任何能够访问到此 bb 地址的设备均拥有完整权限。",
      signInAnotherLabel: "登录其他设备",
      signInAnotherDesc: "生成一次性配对码（10 分钟内有效）。",
      getACode: "获取配对码",
      done: "完成",
      signedInDevicesSection: "已登录设备",
      revokeTakesEffectNote: "撤销操作将在开启“要求登录”后正式生效。",
      loading: "加载中…",
      noOtherDevices: "当前没有其他已登录设备。",
    },
    "zh-TW": {
      requestFailed: "請求失敗。",
      qrAlt: "供其他裝置掃碼登入的 QR Code",
      expiredPrompt: "請先取得新的配對碼，然後在另一台裝置上掃碼或輸入代碼。",
      enterCodePrompt: "請在另一台裝置的登入畫面輸入此配對碼。",
      scanOrEnterPrompt:
        "在另一台裝置上掃描此 QR Code，或在其登入畫面輸入配對碼。",
      pairingCodeAria: "配對碼",
      copyPairingCode: "複製配對碼",
      codeExpired: "配對碼已過期",
      makingCode: "正在產生配對碼…",
      getNewCode: "重新取得配對碼",
      codeExpiresIn: "配對碼將於 {time} 後過期",
      oneTimeNote: "此配對碼僅可使用一次。在下方撤銷裝置即可將其登出。",
      thisDevicePill: "目前裝置",
      usedAgo: "{time}使用過",
      signOut: "登出",
      revoke: "撤銷存取",
      noteParagraph1:
        "在透過區域網路路由、Tailscale 或代理伺服器向其他裝置開放 bb 前，請先開啟「要求登入」。此電腦本身無需登入。",
      noteParagraph2:
        "開啟期間，舊版行動應用程式僅可透過 bb connect 連線；直接呼叫 bb API 的舊版外掛需更新後才可存取。",
      changeRequireError: "無法變更是否要求裝置登入。",
      makeCodeError: "無法產生配對碼。",
      revokeError: "無法撤銷該裝置。",
      signInSection: "登入驗證",
      requireSignInLabel: "要求登入",
      requireSignInOnDesc: "其他裝置首次連線時需使用配對碼登入一次。",
      requireSignInOffDesc:
        "已關閉：任何可連線至此 bb 位址的裝置皆擁有完整權限。",
      signInAnotherLabel: "登入其他裝置",
      signInAnotherDesc: "產生一次性配對碼（10 分鐘內有效）。",
      getACode: "取得配對碼",
      done: "完成",
      signedInDevicesSection: "已登入裝置",
      revokeTakesEffectNote: "撤銷操作將在開啟「要求登入」後正式生效。",
      loading: "載入中…",
      noOtherDevices: "目前沒有其他已登入裝置。",
    },
  },
);

function errorText(error: unknown, fallback: string): string {
  const httpError = asHttpError(error);
  return (
    (httpError === null ? null : getHttpErrorMessage(httpError)) ?? fallback
  );
}

async function changeRequireSignIn(
  enabled: boolean,
): Promise<SetRequireSignInResponse> {
  try {
    return await sdk.experimental_access.setRequireSignIn({ enabled });
  } catch (error) {
    if (
      asHttpError(error)?.code !== ACCESS_SIGN_IN_THIS_DEVICE_FIRST_ERROR_CODE
    ) {
      throw error;
    }
  }
  const pairing = await sdk.experimental_access.createPairing();
  await redeemPairingCode(pairing.code, getBbDesktopInfo());
  return sdk.experimental_access.setRequireSignIn({ enabled });
}

function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

function qrCodeDataUrl(value: string): Promise<string> {
  return import("qrcode").then((QRCode) =>
    QRCode.toDataURL(value, { margin: 1, width: 320 }),
  );
}

function QrCodeImage({ value, alt }: { value: string; alt: string }) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void qrCodeDataUrl(value).then(
      (url) => {
        if (!cancelled) setDataUrl(url);
      },
      () => {
        if (!cancelled) setDataUrl(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [value]);
  if (dataUrl === null) return <div className="size-40" />;
  return (
    <img
      src={dataUrl}
      alt={alt}
      className="size-40 rounded-md border border-border"
    />
  );
}

function formatRemaining(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function isLoopbackOrigin(origin: string): boolean {
  const { hostname } = new URL(origin);
  return (
    hostname === "localhost" ||
    hostname === "[::1]" ||
    /^127(?:\.\d{1,3}){3}$/u.test(hostname)
  );
}

function usePairingLinkOrigin(): string | null {
  const serverUrl = useSystemConfig().data?.serverUrl ?? null;
  if (!isLoopbackOrigin(window.location.origin)) return window.location.origin;
  return serverUrl !== null && !isLoopbackOrigin(serverUrl)
    ? new URL(serverUrl).origin
    : null;
}

function PairingPanel({
  pairing,
  minting,
  onRenew,
}: {
  pairing: AccessPairing;
  minting: boolean;
  onRenew: () => void;
}) {
  const { t } = devicesSettingsI18n.useTranslate();
  const now = useNow(1000);
  const remainingMs = pairing.expiresAt - now;
  const expired = remainingMs <= 0;
  const linkOrigin = usePairingLinkOrigin();
  const link =
    linkOrigin === null ? null : pairingLink(linkOrigin, pairing.code);
  return (
    <div className="@container/device-pairing min-w-0">
      <div className="flex flex-col gap-3 rounded-md border border-border bg-surface-recessed/50 px-3 py-3 @min-[32rem]/device-pairing:flex-row @min-[32rem]/device-pairing:items-start">
        {link !== null && (
          <div
            className={cn(
              "shrink-0 self-center @min-[32rem]/device-pairing:self-start",
              expired && "opacity-40 saturate-0",
            )}
          >
            <QrCodeImage value={link} alt={t("qrAlt")} />
          </div>
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-sm">
            {expired
              ? t("expiredPrompt")
              : link === null
                ? t("enterCodePrompt")
                : t("scanOrEnterPrompt")}
          </p>
          <div className="flex w-full items-center gap-1 rounded-lg border border-border bg-surface-recessed py-1 pl-3.5 pr-1 @min-[32rem]/device-pairing:max-w-xs">
            <span
              aria-label={t("pairingCodeAria")}
              className={cn(
                "min-w-0 flex-1 truncate font-mono text-sm font-medium tracking-widest",
                expired
                  ? "text-muted-foreground line-through"
                  : "text-foreground",
              )}
            >
              {pairing.code}
            </span>
            {!expired && (
              <CopyButton text={pairing.code} label={t("copyPairingCode")} />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-subtle-foreground">
            {expired ? (
              <>
                <span>{t("codeExpired")}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground"
                  disabled={minting}
                  onClick={onRenew}
                >
                  {minting ? t("makingCode") : t("getNewCode")}
                </Button>
              </>
            ) : (
              <span role="timer" className="tabular-nums">
                {t("codeExpiresIn", { time: formatRemaining(remainingMs) })}
              </span>
            )}
          </div>
          <p className="text-xs text-subtle-foreground/75">
            {t("oneTimeNote")}
          </p>
        </div>
      </div>
    </div>
  );
}

function CredentialRow({
  credential,
  now,
  revoking,
  onRevoke,
}: {
  credential: AccessCredential;
  now: number;
  revoking: boolean;
  onRevoke: () => void;
}) {
  const { t } = devicesSettingsI18n.useTranslate();
  return (
    <li className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">{credential.label}</span>
          {credential.current && (
            <Pill variant="secondary" size="sm">
              {t("thisDevicePill")}
            </Pill>
          )}
        </div>
        <p className="truncate text-xs text-subtle-foreground">
          {credential.origin.replace(/^[a-z][a-z0-9+.-]*:\/\//iu, "")} ·{" "}
          {t("usedAgo", {
            time: formatRelativeTime({ timestamp: credential.lastUsedAt, now }),
          })}
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={revoking}
        onClick={onRevoke}
      >
        {credential.current ? t("signOut") : t("revoke")}
      </Button>
    </li>
  );
}

function SignInNote() {
  const { t } = devicesSettingsI18n.useTranslate();
  return (
    <div className="flex items-start gap-2 rounded-md border border-border bg-surface-recessed/50 px-3 py-2.5">
      <Icon
        name="Info"
        className="mt-px size-3.5 shrink-0 text-muted-foreground"
      />
      <div className="min-w-0 space-y-1.5 text-xs leading-snug text-subtle-foreground">
        <p>{t("noteParagraph1")}</p>
        <p>{t("noteParagraph2")}</p>
      </div>
    </div>
  );
}

export function DevicesSettingsSection() {
  const { t } = devicesSettingsI18n.useTranslate();
  const queryClient = useQueryClient();
  const now = useNow(60_000);
  const requireSignIn = useSystemConfig().data?.requireSignIn ?? false;
  const change = useMutation({
    mutationFn: changeRequireSignIn,
    meta: { errorMessage: t("changeRequireError") },
    onSuccess: (result) => {
      writeCachedRequireSignIn(queryClient, result.requireSignIn);
      invalidateAccessCredentials(queryClient);
    },
  });
  const checked = change.isPending ? change.variables : requireSignIn;
  const credentials = useQuery({
    queryKey: accessCredentialsQueryKey,
    queryFn: ({ signal }) =>
      sdk.experimental_access.listCredentials({ signal }),
  });
  const [pairing, setPairing] = useState<AccessPairing | null>(null);
  const mint = useMutation({
    mutationFn: () => sdk.experimental_access.createPairing(),
    meta: { errorMessage: t("makeCodeError") },
    onSuccess: setPairing,
  });
  const revoke = useMutation({
    mutationFn: (credential: AccessCredential) =>
      sdk.experimental_access.revokeCredential({ id: credential.id }),
    meta: { errorMessage: t("revokeError") },
    onSuccess: (_result, credential) => {
      if (credential.current) {
        navigatePage("device-revoked");
        return;
      }
      invalidateAccessCredentials(queryClient);
    },
  });

  const list = credentials.data?.credentials ?? [];

  return (
    <>
      <SettingsSection
        anchor="Sign-in"
        title={t("signInSection")}
        banner={<SignInNote />}
      >
        <SettingsRowList>
          <SettingsRow>
            <SettingsWithControl
              anchor="Require sign-in"
              label={t("requireSignInLabel")}
              description={
                checked ? t("requireSignInOnDesc") : t("requireSignInOffDesc")
              }
            >
              <Switch
                checked={checked}
                aria-label={t("requireSignInLabel")}
                onCheckedChange={(enabled) => change.mutate(enabled)}
              />
            </SettingsWithControl>
          </SettingsRow>
          <SettingsRow className="block">
            <SettingsWithControl
              anchor="Sign in another device"
              label={t("signInAnotherLabel")}
              description={t("signInAnotherDesc")}
              controlPlacement="trailing"
            >
              {pairing === null ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={mint.isPending}
                  onClick={() => mint.mutate()}
                >
                  {mint.isPending ? t("makingCode") : t("getACode")}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPairing(null)}
                >
                  {t("done")}
                </Button>
              )}
            </SettingsWithControl>
            {pairing !== null && (
              <div className="mt-3">
                <PairingPanel
                  key={pairing.code}
                  pairing={pairing}
                  minting={mint.isPending}
                  onRenew={() => mint.mutate()}
                />
              </div>
            )}
          </SettingsRow>
        </SettingsRowList>
      </SettingsSection>
      <SettingsSection
        anchor="Signed-in devices"
        title={t("signedInDevicesSection")}
        description={checked ? undefined : t("revokeTakesEffectNote")}
      >
        {credentials.isPending ? (
          <p className="text-sm text-subtle-foreground" role="status">
            {t("loading")}
          </p>
        ) : credentials.isError ? (
          <p className="text-sm text-destructive" role="alert">
            {errorText(credentials.error, t("requestFailed"))}
          </p>
        ) : list.length === 0 ? (
          <p className="text-sm text-subtle-foreground">
            {t("noOtherDevices")}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {list.map((credential) => (
              <CredentialRow
                key={credential.id}
                credential={credential}
                now={now}
                revoking={
                  revoke.isPending && revoke.variables?.id === credential.id
                }
                onRevoke={() => revoke.mutate(credential)}
              />
            ))}
          </ul>
        )}
      </SettingsSection>
    </>
  );
}
