import PropTypes from 'prop-types';
import uuid from 'react-native-uuid';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import EmojiModal from 'react-native-emoji-modal';
import React, { useState, useEffect, useCallback } from 'react';
import { doc, setDoc, getDoc, onSnapshot } from 'firebase/firestore';
import { Send, Bubble, GiftedChat, InputToolbar } from 'react-native-gifted-chat';
import {
  View,
  Text,
  Keyboard,
  StyleSheet,
  BackHandler,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';

import { colors } from '../config/constants';
import { auth, database } from '../config/firebase';
import ChatBotService from '../services/ChatBotService';
import { uploadImage } from '../config/supabase';
import E2EE from '../services/E2EE';
import { testSupabaseConfig, testSupabaseStorage, testListBuckets } from '../utils/supabaseTest';

const RenderLoadingUpload = () => (
  <View style={styles.loadingContainerUpload}>
    <ActivityIndicator size="large" color={colors.teal} />
  </View>
);

const RenderLoading = () => (
  <View style={styles.loadingContainer}>
    <ActivityIndicator size="large" color={colors.teal} />
  </View>
);

const RenderBubble = (props) => (
  <Bubble
    {...props}
    wrapperStyle={{
      right: { backgroundColor: colors.primary },
      left: { backgroundColor: 'lightgrey' },
    }}
  />
);

const RenderAttach = (props) => (
  <TouchableOpacity {...props} style={styles.addImageIcon}>
    <View>
      <Ionicons name="attach-outline" size={32} color={colors.teal} />
    </View>
  </TouchableOpacity>
);

const RenderInputToolbar = (props, handleEmojiPanel, startVideoCall) => (
  <View
    style={{
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 4,
      backgroundColor: 'white',
    }}
  >
    <InputToolbar
      {...props}
      renderActions={() => RenderActions(handleEmojiPanel, startVideoCall)}
      containerStyle={styles.inputToolbar}
    />
    <Send {...props}>
      <View style={styles.sendIconContainer}>
        <Ionicons name="send" size={24} color={colors.teal} />
      </View>
    </Send>
  </View>
);

const RenderActions = (handleEmojiPanel, startVideoCall) => (
  <View style={styles.actionButtonsContainer}>
    <TouchableOpacity style={styles.videoCallButton} onPress={startVideoCall}>
      <Ionicons name="videocam" size={24} color={colors.teal} />
    </TouchableOpacity>
    <TouchableOpacity style={styles.emojiIcon} onPress={handleEmojiPanel}>
      <View>
        <Ionicons name="happy-outline" size={32} color={colors.teal} />
      </View>
    </TouchableOpacity>
  </View>
);

function Chat({ route, navigation }) {
  const [messages, setMessages] = useState([]);
  const [modal, setModal] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [isChatBotChat, setIsChatBotChat] = useState(false);
  const [isProcessingAI, setIsProcessingAI] = useState(false);
  const [scrollToBottom, setScrollToBottom] = useState(false);

  useEffect(() => {
    // Test Supabase configuration on component mount
    testSupabaseConfig();
    testSupabaseStorage();
    testListBuckets();
    
    const unsubscribe = onSnapshot(doc(database, 'chats', route.params.id), async (document) => {
      const chatData = document.data();
      const mapped = chatData.messages.map((message) => ({
        ...message,
        createdAt: message.createdAt.toDate(),
        image: message.image ?? '',
      }));

      // Decrypt direct chat messages if needed
      const newMessages = await Promise.all(
        mapped.map((msg) => E2EE.decryptMessageIfNeeded(chatData, msg))
      );

      setMessages(newMessages);
      
      // Check if this is a ChatBot chat
      setIsChatBotChat(ChatBotService.isChatBotChat(chatData));
      
      // Handle incoming calls
      if (chatData.activeCall && chatData.activeCall.from !== auth.currentUser.email) {
        Alert.alert(
          'Incoming Call',
          `Incoming call from ${chatData.activeCall.from}`,
          [
            {
              text: 'Decline',
              style: 'cancel',
              onPress: async () => {
                await setDoc(
                  doc(database, 'chats', route.params.id),
                  { activeCall: null },
                  { merge: true }
                );
              },
            },
            {
              text: 'Accept',
              onPress: () => {
                navigation.navigate('Call', { channelName: chatData.activeCall.channelName });
              },
            },
          ]
        );
      }
      
      // Trigger scroll to bottom when new messages arrive
      setScrollToBottom(true);
    });

    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      //  Dismiss the keyboard
      Keyboard.dismiss();
      //  If the emoji panel is open, close it
      if (modal) {
        setModal(false);
        return true;
      }
      return false;
    });

    //  Dismiss the emoji panel when the keyboard is shown
    const keyboardDidShowListener = Keyboard.addListener('keyboardDidShow', () => {
      if (modal) setModal(false);
    });

    // Cleanup
    return () => {
      unsubscribe();
      backHandler.remove();
      keyboardDidShowListener.remove();
    };
  }, [route.params.id, modal]);

  // Reset scroll trigger after scrolling
  useEffect(() => {
    if (scrollToBottom) {
      const timer = setTimeout(() => {
        setScrollToBottom(false);
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [scrollToBottom]);

  const onSend = useCallback(
    async (m = []) => {
      // Get messages
      const chatDocRef = doc(database, 'chats', route.params.id);
      const chatDocSnap = await getDoc(chatDocRef);

      const chatData = chatDocSnap.data();
      const data = chatData.messages.map((message) => ({
        ...message,
        createdAt: message.createdAt.toDate(),
        image: message.image ?? '',
      }));

      // Attach new message (possibly encrypted for direct human chats)
      const baseMessage = { ...m[0], sent: true, received: false };

      let messageToStore = baseMessage;
      if (!isChatBotChat && !chatData.groupName && baseMessage.text) {
        const encrypted = await E2EE.encryptForDirectChat(chatData, baseMessage.text);
        if (encrypted) {
          messageToStore = {
            ...baseMessage,
            text: '', // text moved to ciphertext
            e2ee: true,
            e2eePayload: {
              version: encrypted.version,
              nonce: encrypted.nonce,
              ciphertext: encrypted.ciphertext,
              sender: encrypted.sender,
              senderPublicKey: encrypted.senderPublicKey,
            },
          };
        }
      }

      const messagesWillSend = [messageToStore];
      const chatMessages = GiftedChat.append(data, messagesWillSend);

      // Ensure userEmails field exists for listing query
      const userEmails = (chatData.users || []).map((u) => u.email).filter(Boolean);

      setDoc(
        doc(database, 'chats', route.params.id),
        {
          messages: chatMessages,
          lastUpdated: Date.now(),
          ...(userEmails.length ? { userEmails } : {}),
        },
        { merge: true }
      );

      // If this is a ChatBot chat, process the message for AI response
      if (isChatBotChat && m[0].text && !ChatBotService.isChatBotUser(m[0].user._id)) {
        setIsProcessingAI(true);
        try {
          await ChatBotService.processMessage(route.params.id, m[0].text, auth.currentUser);
        } catch (error) {
          console.error('Error processing ChatBot message:', error);
        } finally {
          setIsProcessingAI(false);
        }
      }
    },
    [route.params.id, isChatBotChat]
  );

  const pickImage = async () => {
    try {
      // Request permission first
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      
      if (permissionResult.granted === false) {
        alert('Permission to access camera roll is required!');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        allowsEditing: true,
        quality: 1,
      });

      if (!result.canceled) {
        await uploadImageAsync(result.assets[0]);
      }
    } catch (error) {
      console.error('Error picking image:', error);
      alert('Failed to pick image. Please try again.');
    }
  };

  const uploadImageAsync = async (imageAsset) => {
    try {
      setUploading(true);
      console.log('Starting image upload for:', imageAsset.uri);
      const imageUrl = await uploadImage(imageAsset.uri);
      setUploading(false);
      // Send the image message
      onSend([
        {
          _id: uuid.v4(),
          createdAt: new Date(),
          text: '',
          image: imageUrl,
          user: {
            _id: auth?.currentUser?.email,
            name: auth?.currentUser?.displayName,
            avatar: auth?.currentUser?.photoURL || 'https://i.pravatar.cc/300',
          },
        },
      ]);
    } catch (error) {
      console.error('Error uploading image:', error);
      setUploading(false);
      alert('Failed to upload image. Please try again.');
    }
  };

  const handleEmojiPanel = useCallback(() => {
    setModal((prevModal) => {
      if (prevModal) {
        // If the modal is already open, close it
        Keyboard.dismiss();
        return false;
      }
      // If the modal is closed, open it
      Keyboard.dismiss();
      return true;
    });
  }, []);

  const startVideoCall = async () => {
    try {
      // Write activeCall object to Firestore
      await setDoc(
        doc(database, 'chats', route.params.id),
        {
          activeCall: {
            channelName: route.params.id,
            from: auth.currentUser.email,
            timestamp: Date.now(),
          },
        },
        { merge: true }
      );

      // Navigate to Call screen
      navigation.navigate('Call', { channelName: route.params.id });
    } catch (error) {
      console.error('Error starting video call:', error);
      Alert.alert('Error', 'Failed to start video call. Please try again.');
    }
  };

  return (
    <>
      {uploading && RenderLoadingUpload()}
      {isProcessingAI && (
        <View style={styles.aiProcessingContainer}>
          <ActivityIndicator size="small" color={colors.teal} />
          <Text style={styles.aiProcessingText}>AI is thinking...</Text>
        </View>
      )}
      <GiftedChat
        messages={messages}
        showAvatarForEveryMessage={false}
        showUserAvatar={false}
        onSend={(messagesArr) => onSend(messagesArr)}
        imageStyle={{ height: 212, width: 212 }}
        messagesContainerStyle={{ backgroundColor: '#fff' }}
        textInputStyle={{ backgroundColor: '#fff', borderRadius: 20 }}
        user={{
          _id: auth?.currentUser?.email,
          name: auth?.currentUser?.displayName,
          avatar: 'https://i.pravatar.cc/300',
        }}
        renderBubble={(props) => RenderBubble(props)}
        renderSend={isChatBotChat ? undefined : (props) => RenderAttach({ ...props, onPress: pickImage })}
        renderUsernameOnMessage
        renderAvatarOnTop
        renderInputToolbar={isChatBotChat ? undefined : (props) => RenderInputToolbar(props, handleEmojiPanel, startVideoCall)}
        minInputToolbarHeight={56}
        scrollToBottom={scrollToBottom}
        scrollToBottomComponent={() => (
          <View style={styles.scrollToBottomStyle}>
            <Ionicons name="chevron-down" size={24} color={colors.teal} />
          </View>
        )}
        onPressActionButton={isChatBotChat ? undefined : handleEmojiPanel}
        renderLoading={RenderLoading}
      />

      {modal && !isChatBotChat && (
        <EmojiModal
          onPressOutside={handleEmojiPanel}
          modalStyle={styles.emojiModal}
          containerStyle={styles.emojiContainerModal}
          backgroundStyle={styles.emojiBackgroundModal}
          columns={5}
          emojiSize={66}
          activeShortcutColor={colors.primary}
          onEmojiSelected={(emoji) => {
            onSend([
              {
                _id: uuid.v4(),
                createdAt: new Date(),
                text: emoji,
                user: {
                  _id: auth?.currentUser?.email,
                  name: auth?.currentUser?.displayName,
                  avatar: 'https://i.pravatar.cc/300',
                },
              },
            ]);
          }}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  addImageIcon: {
    borderRadius: 16,
    bottom: 8,
    height: 32,
    width: 32,
  },
  aiProcessingContainer: {
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    borderRadius: 20,
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 6,
    position: 'absolute',
    right: 10,
    top: 10,
    zIndex: 1000,
  },
  aiProcessingText: {
    color: 'white',
    fontSize: 12,
    marginLeft: 6,
  },
  emojiBackgroundModal: {},
  emojiContainerModal: {
    height: 348,
    width: 396,
  },
  emojiIcon: {
    borderRadius: 16,
    bottom: 8,
    height: 32,
    marginLeft: 4,
    width: 32,
  },
  emojiModal: {},
  inputToolbar: {
    alignItems: 'center',
    backgroundColor: 'white',
    borderColor: colors.grey,
    borderRadius: 22,
    borderWidth: 0.5,
    flex: 1,
    flexDirection: 'row',
    marginHorizontal: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  loadingContainer: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  loadingContainerUpload: {
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 999,
  },
  scrollToBottomStyle: {
    borderColor: colors.grey,
    borderRadius: 28,
    borderWidth: 1,
    bottom: 12,
    height: 56,
    position: 'absolute',
    right: 12,
    width: 56,
  },
  sendIconContainer: {
    alignItems: 'center',
    backgroundColor: 'white',
    borderColor: colors.grey,
    borderRadius: 22,
    borderWidth: 0.5,
    height: 44,
    justifyContent: 'center',
    marginRight: 8,
    width: 44,
  },
  actionButtonsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
  },
  videoCallButton: {
    borderRadius: 16,
    height: 32,
    width: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

Chat.propTypes = {
  route: PropTypes.object.isRequired,
};

export default Chat;
