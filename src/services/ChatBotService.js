import { doc, setDoc, getDoc } from 'firebase/firestore';
import { GiftedChat } from 'react-native-gifted-chat';

import { database } from '../config/firebase';
import { CHATBOT_CONFIG, generateGeminiResponse } from '../config/gemini';

class ChatBotService {
  static isProcessing = false;

  // Create or get ChatBot user document
  static async createChatBotUser() {
    try {
      const chatbotUserRef = doc(database, 'users', CHATBOT_CONFIG.email);
      const chatbotUserDoc = await getDoc(chatbotUserRef);

      if (!chatbotUserDoc.exists()) {
        await setDoc(chatbotUserRef, {
          email: CHATBOT_CONFIG.email,
          name: CHATBOT_CONFIG.name,
          avatar: CHATBOT_CONFIG.avatar,
          description: CHATBOT_CONFIG.description,
          isChatBot: true,
          createdAt: new Date(),
        });
        console.log('ChatBot user created successfully');
      }
    } catch (error) {
      console.error('Error creating ChatBot user:', error);
    }
  }

  // Create a chat with the ChatBot for a user
  static async createChatBotChat(currentUser) {
    try {
      const newChatRef = doc(database, 'chats', `chatbot-${currentUser.email}`);
      
      await setDoc(newChatRef, {
        lastUpdated: Date.now(),
        groupName: '',
        users: [
          {
            email: currentUser.email,
            name: currentUser.displayName,
            deletedFromChat: false,
          },
          {
            email: CHATBOT_CONFIG.email,
            name: CHATBOT_CONFIG.name,
            deletedFromChat: false,
          },
        ],
        userEmails: [currentUser.email, CHATBOT_CONFIG.email],
        lastAccess: [
          { email: currentUser.email, date: Date.now() },
          { email: CHATBOT_CONFIG.email, date: Date.now() },
        ],
        messages: [
          {
            _id: 'welcome-message',
            text: `Hello! I'm ${CHATBOT_CONFIG.name}, your AI assistant. How can I help you today?`,
            createdAt: new Date(),
            user: {
              _id: CHATBOT_CONFIG.email,
              name: CHATBOT_CONFIG.name,
              avatar: CHATBOT_CONFIG.avatar,
            },
            sent: true,
            received: true,
          },
        ],
        isChatBotChat: true,
      });

      return newChatRef.id;
    } catch (error) {
      console.error('Error creating ChatBot chat:', error);
      throw error;
    }
  }

  // Process incoming message and generate AI response
  static async processMessage(chatId, userMessage, currentUser) {
    if (ChatBotService.isProcessing) {
      return;
    }

    ChatBotService.isProcessing = true;

    try {
      // Get chat history for context
      const chatDocRef = doc(database, 'chats', chatId);
      const chatDocSnap = await getDoc(chatDocRef);
      
      if (!chatDocSnap.exists()) {
        throw new Error('Chat not found');
      }

      const chatData = chatDocSnap.data();
      const conversationHistory = chatData.messages || [];

      // Generate AI response
      const aiResponse = await generateGeminiResponse(userMessage, conversationHistory);

      if (aiResponse.success) {
        // Add AI response to chat using GiftedChat.append for proper ordering
        const newMessage = {
          _id: `ai-${Date.now()}`,
          text: aiResponse.response,
          createdAt: new Date(),
          user: {
            _id: CHATBOT_CONFIG.email,
            name: CHATBOT_CONFIG.name,
            avatar: CHATBOT_CONFIG.avatar,
          },
          sent: true,
          received: true,
        };

        // Use GiftedChat.append to maintain proper message ordering
        const updatedMessages = GiftedChat.append(conversationHistory, [newMessage]);
        
        await setDoc(
          chatDocRef,
          {
            messages: updatedMessages,
            lastUpdated: Date.now(),
          },
          { merge: true }
        );

        return newMessage;
      }
      
      console.error('AI response generation failed:', aiResponse.error);
      throw new Error(aiResponse.error);
    } catch (error) {
      console.error('Error processing ChatBot message:', error);
      throw error;
    } finally {
      ChatBotService.isProcessing = false;
    }
  }

  // Check if a chat is a ChatBot chat
  static isChatBotChat(chatData) {
    return chatData.isChatBotChat === true;
  }

  // Check if a user is the ChatBot
  static isChatBotUser(userEmail) {
    return userEmail === CHATBOT_CONFIG.email;
  }

  // Get ChatBot configuration
  static getChatBotConfig() {
    return CHATBOT_CONFIG;
  }
}

export default ChatBotService; 