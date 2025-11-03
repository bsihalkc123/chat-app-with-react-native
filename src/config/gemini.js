import Constants from 'expo-constants';
import { GoogleGenerativeAI } from '@google/generative-ai';

// Get API key from environment variables or constants
const GEMINI_API_KEY = Constants.expoConfig?.extra?.geminiApiKey || process.env.GEMINI_API_KEY;

if (!GEMINI_API_KEY) {
  console.warn('Gemini API key not found. Please add GEMINI_API_KEY to your environment variables or app.config.js');
}

// Initialize Gemini AI
const genAI = GEMINI_API_KEY ? new GoogleGenerativeAI(GEMINI_API_KEY) : null;

// Create a model instance
const model = genAI ? genAI.getGenerativeModel({ model: 'gemini-2.5-flash' }) : null;

// ChatBot configuration
export const CHATBOT_CONFIG = {
  name: 'AI Assistant',
  email: 'ai-assistant@chatbot.com',
  avatar: 'https://img.freepik.com/free-psd/cute-3d-robot-waving-hand-cartoon-vector-icon-illustration-people-technology-isolated-flat-vector_138676-10649.jpg?semt=ais_hybrid&w=740',
  description: 'Your helpful AI assistant powered by Gemini',
  systemPrompt: `You are a helpful AI assistant integrated into a chat application. 
  Be friendly, concise, and helpful in your responses. 
  Keep responses conversational and engaging. 
  If asked about your capabilities, mention that you can help with general questions, 
  provide information, assist with tasks, and engage in casual conversation.`,
};

// Function to generate response from Gemini
export const generateGeminiResponse = async (userMessage, conversationHistory = []) => {
  if (!model) {
    return {
      success: false,
      error: 'Gemini API not configured. Please add your API key.',
      response: 'Sorry, I am not available at the moment. Please check your configuration.'
    };
  }

  try {
    // Build conversation history for Gemini
    const history = conversationHistory
      .filter(msg => msg.text && msg.text.trim() !== '') // Only include messages with text
      .map(msg => ({
        role: msg.user._id === CHATBOT_CONFIG.email ? 'model' : 'user',
        parts: [{ text: msg.text.trim() }],
      }));

    // Create a chat session
    const chat = model.startChat({
      history,
      generationConfig: {
        maxOutputTokens: 1000,
        temperature: 0.7,
      },
    });

    // Generate response
    const result = await chat.sendMessage(userMessage);
    const response = await result.response;
    const text = response.text();

    return {
      success: true,
      response: text,
      error: null
    };
  } catch (error) {
    console.error('Error generating Gemini response:', error);
    return {
      success: false,
      error: error.message,
      response: 'Sorry, I encountered an error while processing your message. Please try again.'
    };
  }
};

// Function to check if Gemini is available
export const isGeminiAvailable = () => !!GEMINI_API_KEY && !!model;

export default {
  genAI,
  model,
  CHATBOT_CONFIG,
  generateGeminiResponse,
  isGeminiAvailable,
}; 