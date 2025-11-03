import Constants from 'expo-constants';

// Get UploadThing credentials from environment variables
const UPLOADTHING_SECRET = Constants.expoConfig?.extra?.uploadThingSecret || process.env.EXPO_PUBLIC_UPLOADTHING_SECRET;
const UPLOADTHING_APP_ID = Constants.expoConfig?.extra?.uploadThingAppId || process.env.EXPO_PUBLIC_UPLOADTHING_APP_ID;

// Helper function to upload images to UploadThing
export const uploadImage = async (imageAsset) => {
  try {
    // Check if UploadThing is configured
    if (!UPLOADTHING_SECRET || !UPLOADTHING_APP_ID) {
      throw new Error('UploadThing not configured. Please add your UploadThing credentials to environment variables.');
    }

    // Create a file object from the image asset
    const file = {
      uri: imageAsset.uri,
      name: `image_${Date.now()}.jpg`,
      type: 'image/jpeg',
    };

    console.log('Uploading image to UploadThing:', file);

    // Convert image to blob
    const response = await fetch(file.uri);
    const blob = await response.blob();

    // Create FormData for upload
    const formData = new FormData();
    formData.append('file', blob, file.name);

    // Get presigned URL from UploadThing
    const presignedResponse = await fetch('https://uploadthing.com/api/prepareUpload', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${UPLOADTHING_SECRET}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        files: [{
          name: file.name,
          size: blob.size,
          type: file.type,
        }],
        routeConfig: {
          imageUploader: {
            maxFileSize: '4MB',
            maxFileCount: 1,
          }
        }
      }),
    });

    if (!presignedResponse.ok) {
      throw new Error(`Failed to get presigned URL: ${presignedResponse.statusText}`);
    }

    const presignedData = await presignedResponse.json();
    
    if (!presignedData.success || !presignedData.data || !presignedData.data[0]) {
      throw new Error('Failed to get presigned URL from UploadThing');
    }

    const presignedUrl = presignedData.data[0].presignedUrl;
    const key = presignedData.data[0].key;

    // Upload to presigned URL
    const uploadResponse = await fetch(presignedUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': file.type,
      },
      body: blob,
    });

    if (!uploadResponse.ok) {
      throw new Error(`Upload to presigned URL failed: ${uploadResponse.statusText}`);
    }

    // Mark upload as complete
    const completeResponse = await fetch('https://uploadthing.com/api/completeUpload', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${UPLOADTHING_SECRET}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        files: [{
          key: key,
          name: file.name,
          size: blob.size,
          type: file.type,
        }],
      }),
    });

    if (!completeResponse.ok) {
      throw new Error(`Failed to complete upload: ${completeResponse.statusText}`);
    }

    const completeData = await completeResponse.json();
    
    if (completeData.success && completeData.data && completeData.data[0]) {
      console.log('Upload successful:', completeData.data[0].url);
      return completeData.data[0].url;
    } else {
      throw new Error('Upload completion failed');
    }

  } catch (error) {
    console.error('Error uploading image to UploadThing:', error);
    throw error;
  }
}; 