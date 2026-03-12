# cPanel Archive Upload - Setup Instructions

## 📁 Files Required
- `upload_archive.php` - Main endpoint for receiving archive data

## 🚀 Installation Steps

### 1. Upload PHP Script to cPanel
1. Log into your cPanel File Manager
2. Navigate to: `/public_html/api/`
3. Create the `api` folder if it doesn't exist
4. Upload `upload_archive.php` to this location

### 2. Create Archives Directory
1. Navigate to the root directory (one level above `public_html`)
2. Create a new folder named `archives`
3. Set permissions to `755` (read, write, execute for owner)

**Directory structure should look like:**
```
/home/username/
  ├── public_html/
  │   └── api/
  │       └── upload_archive.php
  └── archives/          ← Archives stored here (outside public web)
      └── 2025/
          └── event-123/
              ├── eventDetails.json
              ├── attendance.json
              ├── fines.json
              └── ...
```

### 3. Update PHP Script Configuration
Edit `upload_archive.php` and update the `$uploadDir` path:
```php
// Line ~38
$uploadDir = __DIR__ . '/../../archives/';
```

Adjust the path based on your server structure. The default assumes:
- PHP file is in: `/public_html/api/upload_archive.php`
- Archives folder is in: `/archives/` (two levels up)

### 4. Test the Endpoint
Test if the endpoint is accessible:
```bash
curl -X OPTIONS https://ndkcattendance.com/api/upload_archive.php
```

Should return status `200 OK` with CORS headers.

### 5. Update Firebase App Configuration
The Firebase app is already configured to use:
```
https://ndkcattendance.com/api/upload_archive.php
```

If your domain is different, update the endpoint in:
- `src/services/archiveService.ts` (line 106)

## 🔒 Security Recommendations

### For Production:
1. **Restrict CORS** - Change this line in `upload_archive.php`:
   ```php
   header('Access-Control-Allow-Origin: *');
   ```
   To your specific domain:
   ```php
   header('Access-Control-Allow-Origin: https://your-firebase-app.web.app');
   ```

2. **Disable Error Display** - In production, change:
   ```php
   error_reporting(E_ALL);
   ini_set('display_errors', 1);
   ```
   To:
   ```php
   error_reporting(0);
   ini_set('display_errors', 0);
   ```

3. **Add Authentication** (Optional) - Add API key verification:
   ```php
   $apiKey = $_SERVER['HTTP_X_API_KEY'] ?? '';
   if ($apiKey !== 'your-secret-key') {
       http_response_code(401);
       exit(json_encode(['status' => 'error', 'message' => 'Unauthorized']));
   }
   ```

4. **Enable HTTPS** - Ensure your domain has SSL certificate installed

5. **Set Proper Permissions**:
   - PHP files: `644`
   - Directories: `755`
   - Archives: `644`

## 🧪 Testing the Archive Feature

### From SSG Dashboard:
1. Log in as SSG President
2. Navigate to "Archive Management" section
3. Select an event from the dropdown
4. Enter academic year (e.g., "2025")
5. Click "Archive Event"
6. Check browser console for detailed logs

### Expected Console Output:
```
📦 Exporting data for event: event-123
✅ Data exported: { attendance: 45, fines: 12, excuses: 3 }
📤 Uploading archive to cPanel...
📡 Sending request to: https://ndkcattendance.com/api/upload_archive.php
📥 Response status: 200 OK
📦 Server response: { status: "success", path: "/archives/2025/event-123/" }
✅ Archive uploaded successfully
```

## ❌ Troubleshooting

### "Failed to fetch" Error
**Causes:**
- PHP script not uploaded to correct location
- CORS headers not configured properly
- PHP script has syntax errors
- Endpoint URL is incorrect

**Solutions:**
1. Verify PHP file location: `/public_html/api/upload_archive.php`
2. Check error logs in cPanel
3. Test endpoint with curl: `curl -X OPTIONS https://your-domain.com/api/upload_archive.php`
4. Check browser console for detailed error messages

### "Cannot connect to server" Error
**Causes:**
- Domain is incorrect
- Server is down
- SSL certificate issues (mixed content)

**Solutions:**
1. Verify domain in browser: `https://ndkcattendance.com/api/upload_archive.php`
2. Ensure HTTPS is enabled (not HTTP)
3. Check SSL certificate is valid

### "Permission denied" Error
**Causes:**
- Archives directory doesn't exist
- Wrong permissions on directories

**Solutions:**
1. Create `/archives/` directory manually
2. Set permissions: `chmod 755 archives`
3. Verify PHP script can write to directory

### "Non-JSON response" Error
**Causes:**
- PHP errors being displayed
- Wrong content-type header
- HTML error page instead of JSON

**Solutions:**
1. Check cPanel error logs
2. Temporarily enable error display in PHP
3. Visit endpoint in browser to see actual output

## 📞 Support
For issues with setup, check:
1. Browser console logs (F12 → Console)
2. cPanel error logs (Metrics → Errors)
3. PHP script error logs
4. Network tab (F12 → Network) to see actual request/response

## 🔗 Related Files
- Frontend: `src/services/archiveService.ts`
- UI Component: `src/components/ArchiveManagement.tsx`
- Backend: `public/php-example/upload_archive.php` (this file)
