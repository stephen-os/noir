import { onAction, registerActionTypes, sendNotification } from "@tauri-apps/plugin-notification";

/**
 * Shows a desktop notification with one button; `onClick` runs when it's
 * clicked. Windows reports the click only while the toast is on screen, not
 * once it has moved to the Action Center. Use one `id` per kind of notification.
 */
export async function notifyWithButton({
  id,
  title,
  body,
  button,
  onClick,
}: {
  id: string;
  title: string;
  body: string;
  button: string;
  onClick: () => void;
}): Promise<void> {
  await registerActionTypes([{ id, actions: [{ id, title: button }] }]);
  await onAction((e) => {
    if (e.actionId === id) onClick();
  });
  sendNotification({ title, body, actionTypeId: id });
}
