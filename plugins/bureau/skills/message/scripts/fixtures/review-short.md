Works for the single-file case :+1: One thing to fix before merge.

Upload reads the dedupe flag with the uploader's workspace, but merge (`mergeImportRows`) uses the row's workspaceId. For a shared file they can disagree, and then each sheet keeps its own duplicate rows. Simplest fix: for BULK_IMPORT, always use `seenRowKeys` in merge and drop the flag read there. With the flag off it gives the same rows.

Not blocking: parallel uploads can slip past the row limit since the count isn't atomic. That's already on main, we'll fix it separately.

Please raise the main PR separately when it's ready.
