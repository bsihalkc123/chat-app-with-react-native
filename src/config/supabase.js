import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';

// Get Supabase credentials from environment variables
const SUPABASE_URL = Constants.expoConfig?.extra?.supabaseUrl || process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = Constants.expoConfig?.extra?.supabaseKey || process.env.EXPO_PUBLIC_SUPABASE_KEY;

// Debug: Log configuration (remove in production)
console.log('Supabase Config Debug:', {
  url: SUPABASE_URL ? '✅ Set' : '❌ Missing',
  key: SUPABASE_KEY ? '✅ Set' : '❌ Missing',
  urlValue: SUPABASE_URL?.substring(0, 20) + '...',
  keyValue: SUPABASE_KEY?.substring(0, 10) + '...',
});

// Create Supabase client with proper configuration for React Native
export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Helper function to upload images to Supabase Storage using FormData only
export const uploadImage = async (imageUri) => {
  try {
    if (!SUPABASE_URL || !SUPABASE_KEY) {
      throw new Error('Supabase not configured. Please add your Supabase credentials to environment variables.');
    }

    const timestamp = Date.now();
    const randomString = Math.random().toString(36).substring(2, 8);
    const fileName = `chat-images/${timestamp}_${randomString}.jpg`;

    const formData = new FormData();
    formData.append('file', {
      uri: imageUri,
      type: 'image/jpeg',
      name: fileName.split('/').pop(),
    });

    console.log('Uploading image to Supabase Storage using FormData:', fileName);

    const { data, error } = await supabase.storage
      .from('images')
      .upload(fileName, formData, {
        contentType: 'multipart/form-data',
        upsert: false,
      });

    if (error) {
      throw error;
    }

    const { data: urlData } = supabase.storage
      .from('images')
      .getPublicUrl(fileName);

    console.log('FormData upload successful:', urlData.publicUrl);
    return urlData.publicUrl;
  } catch (error) {
    console.error('Error uploading image to Supabase (FormData):', error);
    throw error;
  }
}; 