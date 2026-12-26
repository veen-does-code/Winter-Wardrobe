# Least-privilege permissions

Each Lambda gets only the actions its code calls, on only this project's bucket
folder (`uploads/`) and table. Logging comes from the
`AWSLambdaBasicExecutionRole` policy.

Applied to all three roles on 26 December 2026.

| Lambda | Code calls | Policy file |
|---|---|---|
| `tagItem` | `rekognition.detect_labels`, `s3.get_object`, `table.put_item` | `tagItem-policy.json` |
| `getOutfits` | `table.query` | `getOutfits-policy.json` |
| `wardrobeApi` | presigned S3 PUT/GET, `s3.delete_object`, `table.query`, `table.put_item`, `table.update_item`, `table.delete_item` | `wardrobeApi-policy.json` |

## Swap them in (per Lambda, about 3 minutes each)

1. Lambda → the function → **Configuration** → **Permissions** → click the **role name**.
2. **Add permissions** → **Create inline policy** → **JSON** tab → paste the policy file → **Next**.
3. Name it `<function>-least-privilege` → **Create policy**.
4. Attach `AWSLambdaBasicExecutionRole` if it isn't there, or the CloudWatch logs stop.
5. Remove every other policy (`PowerUserAccess`, `…FullAccess`, `…ReadOnlyAccess`).

## Test after the swap

- Upload a photo in the app → it gets tagged (tagItem).
- Get outfits (getOutfits).
- Open My wardrobe and remove an item (wardrobeApi).

If something returns `AccessDenied`, the Lambda's CloudWatch log names the missing action.
