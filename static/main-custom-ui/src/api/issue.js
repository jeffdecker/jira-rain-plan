/**
 * Opens a scene's Jira issue on top of the board. The board notices changes made there by
 * itself, within a few seconds. Imported when first needed, for the reason given in backend.js.
 */
export async function openIssue(issueKey) {
  if (import.meta.env.DEV) return;
  try {
    const { ViewIssueModal } = await import('@forge/jira-bridge');
    await new ViewIssueModal({ context: { issueKey } }).open();
  } catch (error) {
    console.error('Rain Plan: could not open the issue', error);
  }
}
