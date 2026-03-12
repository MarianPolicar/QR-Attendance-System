<?php
/**
 * Archive Upload Endpoint for cPanel
 * 
 * This script receives event archive data from the SSG Dashboard
 * and stores it in the archives directory on your cPanel hosting.
 * 
 * Installation:
 * 1. Upload this file to: /public_html/api/upload_archive.php
 * 2. Create archives directory: /archives/ (outside public_html for security)
 * 3. Set proper permissions: chmod 755 on directories, 644 on files
 * 4. Update the $uploadDir path below to match your server structure
 */

// Enable error reporting for debugging (disable in production)
error_reporting(E_ALL);
ini_set('display_errors', 1);

// CORS Headers - Allow requests from your Firebase app
header('Access-Control-Allow-Origin: *'); // In production, replace * with your specific domain
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Content-Type: application/json');

// Handle preflight OPTIONS request
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

// Only allow POST requests
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode([
        'status' => 'error',
        'message' => 'Method not allowed. Only POST requests are accepted.'
    ]);
    exit;
}

try {
    // Archive directory configuration
    // SECURITY: Store archives outside public_html for better security
    $uploadDir = __DIR__ . '/../../archives/'; // Adjust path as needed
    
    // Create main archives directory if it doesn't exist
    if (!file_exists($uploadDir)) {
        if (!mkdir($uploadDir, 0755, true)) {
            throw new Exception('Failed to create archives directory. Check permissions.');
        }
    }

    // Get form data
    $academicYear = $_POST['academicYear'] ?? null;
    $eventId = $_POST['eventId'] ?? null;
    $eventName = $_POST['eventName'] ?? 'Unknown Event';

    // Validate required fields
    if (!$academicYear || !$eventId) {
        throw new Exception('Missing required fields: academicYear and eventId are required.');
    }

    // Sanitize inputs to prevent directory traversal
    $academicYear = preg_replace('/[^a-zA-Z0-9_-]/', '', $academicYear);
    $eventId = preg_replace('/[^a-zA-Z0-9_-]/', '', $eventId);

    // Create event-specific directory structure
    $eventDir = $uploadDir . $academicYear . '/' . $eventId . '/';
    if (!file_exists($eventDir)) {
        if (!mkdir($eventDir, 0755, true)) {
            throw new Exception('Failed to create event directory. Check permissions.');
        }
    }

    // Process uploaded files
    $uploadedFiles = [];
    $expectedFiles = ['eventDetails', 'attendance', 'fines', 'excuses', 'attendanceStatus', 'attendanceLogs'];
    
    foreach ($_FILES as $key => $file) {
        if ($file['error'] === UPLOAD_ERR_OK) {
            // Validate file type (must be JSON)
            $fileInfo = pathinfo($file['name']);
            if (strtolower($fileInfo['extension']) !== 'json') {
                error_log("Skipping non-JSON file: {$file['name']}");
                continue;
            }

            // Generate safe filename
            $filename = preg_replace('/[^a-zA-Z0-9_-]/', '', $fileInfo['filename']) . '.json';
            $filePath = $eventDir . $filename;

            // Move uploaded file
            if (move_uploaded_file($file['tmp_name'], $filePath)) {
                chmod($filePath, 0644); // Set proper file permissions
                $uploadedFiles[] = $filename;
            } else {
                throw new Exception("Failed to save file: {$filename}");
            }
        } elseif ($file['error'] !== UPLOAD_ERR_NO_FILE) {
            throw new Exception("Upload error for {$file['name']}: " . $file['error']);
        }
    }

    // Verify at least some files were uploaded
    if (empty($uploadedFiles)) {
        throw new Exception('No valid files were uploaded.');
    }

    // Create a metadata file
    $metadata = [
        'eventId' => $eventId,
        'eventName' => $eventName,
        'academicYear' => $academicYear,
        'uploadedAt' => date('Y-m-d H:i:s'),
        'files' => $uploadedFiles
    ];
    file_put_contents($eventDir . 'metadata.json', json_encode($metadata, JSON_PRETTY_PRINT));

    // Success response
    http_response_code(200);
    echo json_encode([
        'status' => 'success',
        'message' => 'Archive uploaded successfully',
        'path' => "/archives/{$academicYear}/{$eventId}/",
        'files' => $uploadedFiles,
        'timestamp' => date('Y-m-d H:i:s')
    ]);

} catch (Exception $e) {
    // Error response
    http_response_code(500);
    echo json_encode([
        'status' => 'error',
        'message' => $e->getMessage(),
        'timestamp' => date('Y-m-d H:i:s')
    ]);
    
    // Log error for debugging
    error_log('Archive upload error: ' . $e->getMessage());
}
?>
