# Least-privilege permissions

Each Lambda gets only the actions its code calls, on only this project's bucket
folder (`uploads/`) and table. Logging stays on the role's existing
`AWSLambdaBasicExecutionRole-…` policy.

| Lambda | Code calls | Policy file |
|---|---|---|
| `tagItem` | `rekognition.detect_labels` (reads the photo from S3), `table.put_item` | `tagItem-policy.json` |
| `getOutfits` | `table.query` | `getOutfits-policy.json` |
| `wardrobeApi` | presigned S3 PUT/GET, `s3.delete_object`, `table.query`, `table.delete_item` | `wardrobeApi-policy.json` |

## Swap them in (per Lambda, about 3 minutes each)

1. Lambda → the function → **Configuration** → **Permissions** → click the **role name**.
2. **Add permissions** → **Create inline policy** → **JSON** tab → paste the policy file → **Next**.
3. Name it `<function>-least-privilege` → **Create policy**.
4. Back on the role, remove the broad policies by ticking them → **Remove**:
   - `tagItem`: `AmazonRekognitionReadOnlyAccess`, `AmazonS3ReadOnlyAccess`, `AmazonDynamoDBFullAccess`
   - `getOutfits`: `AmazonDynamoDBReadOnlyAccess`
   - `wardrobeApi`: `AmazonS3FullAccess`, `AmazonDynamoDBFullAccess`
   Keep `AWSLambdaBasicExecutionRole-…`.

## Test after the swap

- Upload a photo in the app → it gets tagged (tagItem).
- Get outfits (getOutfits).
- Open My wardrobe and remove an item (wardrobeApi).

If something returns `AccessDenied`, the Lambda's CloudWatch log names the missing action.
