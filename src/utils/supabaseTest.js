import Constants from 'expo-constants';

// Test Supabase configuration
export const testSupabaseConfig = () => {
  const SUPABASE_URL = Constants.expoConfig?.extra?.supabaseUrl || process.env.EXPO_PUBLIC_SUPABASE_URL;
  const SUPABASE_KEY = Constants.expoConfig?.extra?.supabaseKey || process.env.EXPO_PUBLIC_SUPABASE_KEY;

  console.log('=== Supabase Configuration Test ===');
  console.log('Project URL:', SUPABASE_URL ? '✅ Configured' : '❌ Missing');
  console.log('API Key:', SUPABASE_KEY ? '✅ Configured' : '❌ Missing');

  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error('❌ Supabase not properly configured!');
    console.error('Please add your Supabase credentials to your .env file:');
    console.error('EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co');
    console.error('EXPO_PUBLIC_SUPABASE_KEY=your_api_key_here');
    return false;
  }

  console.log('✅ Supabase configuration looks good!');
  return true;
};

// Test Supabase connectivity
export const testSupabaseConnection = async () => {
  try {
    console.log('Testing Supabase connectivity...');
    
    const SUPABASE_URL = Constants.expoConfig?.extra?.supabaseUrl || process.env.EXPO_PUBLIC_SUPABASE_URL;
    const SUPABASE_KEY = Constants.expoConfig?.extra?.supabaseKey || process.env.EXPO_PUBLIC_SUPABASE_KEY;
    
    if (!SUPABASE_URL || !SUPABASE_KEY) {
      console.error('❌ Supabase credentials missing');
      return false;
    }
    
    console.log('Testing connection to:', SUPABASE_URL);
    
    const response = await fetch(`${SUPABASE_URL}/rest/v1/`, {
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`,
      },
    });

    if (response.ok) {
      console.log('✅ Supabase is accessible!');
      return true;
    } else {
      console.error('❌ Supabase connection test failed:', response.status, response.statusText);
      return false;
    }
  } catch (error) {
    console.error('❌ Supabase connection test error:', error.message);
    return false;
  }
};

// Test listing all storage buckets
export const testListBuckets = async () => {
  try {
    console.log('Listing all storage buckets...');
    
    const SUPABASE_URL = Constants.expoConfig?.extra?.supabaseUrl || process.env.EXPO_PUBLIC_SUPABASE_URL;
    const SUPABASE_KEY = Constants.expoConfig?.extra?.supabaseKey || process.env.EXPO_PUBLIC_SUPABASE_KEY;
    
    if (!SUPABASE_URL || !SUPABASE_KEY) {
      console.error('❌ Supabase credentials missing');
      return false;
    }
    
    const response = await fetch(`${SUPABASE_URL}/storage/v1/bucket`, {
      method: 'GET',
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
      },
    });

    console.log('List buckets response status:', response.status);

    if (response.ok) {
      const buckets = await response.json();
      console.log('✅ Available buckets:', buckets);
      return buckets;
    } else {
      const errorText = await response.text();
      console.error('❌ Failed to list buckets:', response.status, response.statusText);
      console.error('Error details:', errorText);
      return false;
    }
  } catch (error) {
    console.error('❌ List buckets error:', error.message);
    return false;
  }
};

// Test Supabase storage bucket
export const testSupabaseStorage = async () => {
  try {
    console.log('Testing Supabase Storage...');
    
    const SUPABASE_URL = Constants.expoConfig?.extra?.supabaseUrl || process.env.EXPO_PUBLIC_SUPABASE_URL;
    const SUPABASE_KEY = Constants.expoConfig?.extra?.supabaseKey || process.env.EXPO_PUBLIC_SUPABASE_KEY;
    
    if (!SUPABASE_URL || !SUPABASE_KEY) {
      console.error('❌ Supabase credentials missing');
      return false;
    }
    
    console.log('Testing storage bucket access...');
    console.log('URL:', `${SUPABASE_URL}/storage/v1/bucket/images`);
    
    // Test storage bucket access
    const response = await fetch(`${SUPABASE_URL}/storage/v1/bucket/images`, {
      method: 'GET',
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
      },
    });

    console.log('Response status:', response.status);
    console.log('Response status text:', response.statusText);

    if (response.ok) {
      const data = await response.json();
      console.log('✅ Supabase Storage bucket accessible!');
      console.log('Bucket data:', data);
      return true;
    } else {
      const errorText = await response.text();
      console.error('❌ Supabase Storage test failed:', response.status, response.statusText);
      console.error('Error details:', errorText);
      
      if (response.status === 400) {
        console.error('🔍 400 Error usually means:');
        console.error('   - Storage bucket "images" does not exist');
        console.error('   - Need to create the bucket in Supabase dashboard');
        console.error('   - Go to Storage → Create bucket → Name it "images"');
      }
      
      return false;
    }
  } catch (error) {
    console.error('❌ Supabase Storage test error:', error.message);
    return false;
  }
}; 