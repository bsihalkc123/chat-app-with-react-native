import PropTypes from 'prop-types';
import { Ionicons } from '@expo/vector-icons';
import React, { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import {
  doc,
  where,
  query,
  setDoc,
  orderBy,
  deleteDoc,
  collection,
  onSnapshot,
} from 'firebase/firestore';
import {
  Text,
  View,
  Alert,
  Pressable,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';

import { colors } from '../config/constants';
import ContactRow from '../components/ContactRow';
import { auth, database } from '../config/firebase';
import ChatBotService from '../services/ChatBotService';

const Chats = ({ setUnreadCount }) => {
  const navigation = useNavigation();
  const [chats, setChats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedItems, setSelectedItems] = useState([]);
  const [newMessages, setNewMessages] = useState({});

  useFocusEffect(
    useCallback(() => {
      // Load unread messages from AsyncStorage when screen is focused
      const loadNewMessages = async () => {
        try {
          const storedMessages = await AsyncStorage.getItem('newMessages');
          const parsedMessages = storedMessages ? JSON.parse(storedMessages) : {};
          setNewMessages(parsedMessages);
          setUnreadCount(Object.values(parsedMessages).reduce((total, num) => total + num, 0));
        } catch (error) {
          console.log('Error loading new messages from storage', error);
        }
      };

      // Set up Firestore listener for chat updates
      const collectionRef = collection(database, 'chats');
      const q = query(
        collectionRef,
        where('userEmails', 'array-contains', auth?.currentUser?.email),
        orderBy('lastUpdated', 'desc')
      );

      const unsubscribe = onSnapshot(q, (snapshot) => {
        setChats(snapshot.docs);
        setLoading(false);

        snapshot.docChanges().forEach((change) => {
          if (change.type === 'modified') {
            const chatId = change.doc.id;
            const { messages } = change.doc.data();
            const firstMessage = messages[0];

            // Increase unread count if the first message is from someone else
            if (firstMessage && firstMessage.user._id !== auth?.currentUser?.email) {
              setNewMessages((prev) => {
                const updatedMessages = { ...prev, [chatId]: (prev[chatId] || 0) + 1 };
                AsyncStorage.setItem('newMessages', JSON.stringify(updatedMessages));
                return updatedMessages;
              });
            }
          }
        });
      });

      // Load unread messages and start listener when screen is focused
      loadNewMessages();

      // Clean up listener on focus change
      return () => unsubscribe();
    }, [setUnreadCount])
  );

  const handleChatName = (chat) => {
    const { users } = chat.data();
    const currentUser = auth?.currentUser;

    if (chat.data().groupName) {
      return chat.data().groupName;
    }

    if (currentUser?.displayName) {
      return users[0].name === currentUser.displayName ? users[1].name : users[0].name;
    }

    if (currentUser?.email) {
      return users[0].email === currentUser.email ? users[1].email : users[0].email;
    }

    return '~ No Name or Email ~';
  };

  const handleOnPress = async (chat) => {
    const chatId = chat.id;
    if (selectedItems.length) {
      return selectItems(chat);
    }
    // Reset unread count for the selected chat
    setNewMessages((prev) => {
      const updatedMessages = { ...prev, [chatId]: 0 };
      AsyncStorage.setItem('newMessages', JSON.stringify(updatedMessages));
      return updatedMessages;
    });
    navigation.navigate('Chat', { id: chat.id, chatName: handleChatName(chat) });
    return null;
  };

  const handleLongPress = (chat) => {
    selectItems(chat);
  };

  const selectItems = (chat) => {
    if (selectedItems.includes(chat.id)) {
      setSelectedItems(selectedItems.filter((item) => item !== chat.id));
    } else {
      setSelectedItems([...selectedItems, chat.id]);
    }
  };

  const getSelected = (chat) => selectedItems.includes(chat.id);

  const deSelectItems = useCallback(() => {
    setSelectedItems([]); // Clear the selected items
  }, []); // Empty dependency array, since this doesn't rely on any state or props

  const handleFabPress = () => {
    navigation.navigate('Users');
  };

  const handleChatBotPress = useCallback(async () => {
    try {
      // Check if ChatBot chat already exists
      const existingChatBotChat = chats.find(chat => 
        chat.data().isChatBotChat === true
      );
      
      if (existingChatBotChat) {
        // Navigate to existing ChatBot chat
        navigation.navigate('Chat', { 
          id: existingChatBotChat.id, 
          chatName: ChatBotService.getChatBotConfig().name 
        });
      } else {
        // Create new ChatBot chat
        const chatId = await ChatBotService.createChatBotChat(auth.currentUser);
        navigation.navigate('Chat', { 
          id: chatId, 
          chatName: ChatBotService.getChatBotConfig().name 
        });
      }
    } catch (error) {
      console.error('Error creating ChatBot chat:', error);
    }
  }, [navigation, chats]);

  const handleDeleteChat = useCallback(() => {
    Alert.alert(
      selectedItems.length > 1 ? 'Delete selected chats?' : 'Delete this chat?',
      'Messages will be removed from this device.',
      [
        {
          text: 'Delete chat',
          onPress: () => {
            selectedItems.forEach((chatId) => {
              const chat = chats.find((c) => c.id === chatId);
              const updatedUsers = chat
                .data()
                .users.map((user) =>
                  user.email === auth?.currentUser?.email
                    ? { ...user, deletedFromChat: true }
                    : user
                );

              setDoc(doc(database, 'chats', chatId), { users: updatedUsers }, { merge: true });

              const deletedUsers = updatedUsers.filter((user) => user.deletedFromChat).length;
              if (deletedUsers === updatedUsers.length) {
                deleteDoc(doc(database, 'chats', chatId));
              }
            });
            deSelectItems();
          },
        },
        { text: 'Cancel' },
      ],
      { cancelable: true }
    );
  }, [selectedItems, chats, deSelectItems]); // Memoize based on these dependencies


  const updateNavigationOptions = useCallback(() => {
    if (selectedItems.length > 0) {
      navigation.setOptions({
        headerRight: () => (
          <TouchableOpacity style={styles.trashBin} onPress={handleDeleteChat}>
            <Ionicons name="trash" size={24} color={colors.teal} />
          </TouchableOpacity>
        ),
        headerLeft: () => <Text style={styles.itemCount}>{selectedItems.length}</Text>,
      });
    } else {
      navigation.setOptions({
        headerRight: null,
        headerLeft: null,
      });
    }
  }, [selectedItems, navigation, handleDeleteChat]);

  useEffect(() => {
    updateNavigationOptions();
  }, [selectedItems, updateNavigationOptions]);

  // Update unread count when newMessages changes
  useEffect(() => {
    const totalUnread = Object.values(newMessages).reduce((total, num) => total + num, 0);
    setUnreadCount(totalUnread);
  }, [newMessages, setUnreadCount]);

  const handleSubtitle = (chat) => {
    const message = chat.data().messages[0];
    if (!message) return 'No messages yet';

    const isCurrentUser = auth?.currentUser?.email === message.user._id;
    const userName = isCurrentUser ? 'You' : message.user.name.split(' ')[0];
    let messageText;
    if (message.image) {
      messageText = 'sent an image';
    } else if (message.e2ee) {
      messageText = '[Encrypted message]';
    } else if (message.text.length > 20) {
      messageText = `${message.text.substring(0, 20)}...`;
    } else {
      messageText = message.text;
    }

    return `${userName}: ${messageText}`;
  };

  const handleSubtitle2 = (chat) => {
    const options = { year: '2-digit', month: 'numeric', day: 'numeric' };
    return new Date(chat.data().lastUpdated).toLocaleDateString(undefined, options);
  };

  const handleChatAvatar = (chat) => {
    const { users } = chat.data();
    const currentUser = auth?.currentUser;

    if (chat.data().groupName) {
      return null; // Group chats don't have individual avatars
    }

    // Find the other user in the chat (not the current user)
    const otherUser = users.find(user => user.email !== currentUser?.email);
    return otherUser?.avatar || null;
  };

  return (
    <Pressable style={styles.container} onPress={deSelectItems}>
      {loading ? (
        <ActivityIndicator size="large" style={styles.loadingContainer} />
      ) : (
        <ScrollView>
          {chats.length === 0 ? (
            <View style={styles.blankContainer}>
              <Text style={styles.textContainer}>No conversations yet</Text>
              <TouchableOpacity style={styles.chatbotButton} onPress={handleChatBotPress}>
                <View style={styles.chatbotButtonContent}>
                  <Ionicons name="chatbubble-ellipses" size={24} color={colors.teal} />
                  <Text style={styles.chatbotButtonText}>Start chatting with AI Assistant</Text>
                </View>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              {/* ChatBot Option */}
              {(() => {
                const existingChatBotChat = chats.find(chat => 
                  chat.data().isChatBotChat === true
                );
                
                if (existingChatBotChat) {
                  // Show existing ChatBot chat as a regular chat
                  return (
                    <React.Fragment key={existingChatBotChat.id}>
                      <ContactRow
                        name={ChatBotService.getChatBotConfig().name}
                        subtitle={handleSubtitle(existingChatBotChat)}
                        subtitle2={handleSubtitle2(existingChatBotChat)}
                        onPress={() => handleOnPress(existingChatBotChat)}
                        onLongPress={() => handleLongPress(existingChatBotChat)}
                        selected={getSelected(existingChatBotChat)}
                        showForwardIcon={false}
                        newMessageCount={newMessages[existingChatBotChat.id] || 0}
                        avatar={ChatBotService.getChatBotConfig().avatar}
                      />
                    </React.Fragment>
                  );
                } else {
                  // Show ChatBot option to create new chat
                  return (
                    <TouchableOpacity style={styles.chatbotRow} onPress={handleChatBotPress}>
                      <View style={styles.chatbotRowContent}>
                        <View style={styles.chatbotAvatar}>
                          <Ionicons name="chatbubble-ellipses" size={24} color={colors.teal} />
                        </View>
                        <View style={styles.chatbotInfo}>
                          <Text style={styles.chatbotName}>{ChatBotService.getChatBotConfig().name}</Text>
                          <Text style={styles.chatbotSubtitle}>AI Assistant - Powered by Gemini</Text>
                        </View>
                      </View>
                    </TouchableOpacity>
                  );
                }
              })()}
              
              {/* Existing Chats */}
              {chats
                .filter(chat => !chat.data().isChatBotChat) // Filter out ChatBot chats since they're shown separately
                .map((chat) => (
                  <React.Fragment key={chat.id}>
                    <ContactRow
                      style={getSelected(chat) ? styles.selectedContactRow : {}}
                      name={handleChatName(chat)}
                      subtitle={handleSubtitle(chat)}
                      subtitle2={handleSubtitle2(chat)}
                      onPress={() => handleOnPress(chat)}
                      onLongPress={() => handleLongPress(chat)}
                      selected={getSelected(chat)}
                      showForwardIcon={false}
                      newMessageCount={newMessages[chat.id] || 0}
                      avatar={handleChatAvatar(chat)}
                    />
                  </React.Fragment>
                ))}
            </>
          )}
          <View style={styles.blankContainer}>
            <Text style={{ fontSize: 12, margin: 15 }}>
              <Ionicons name="lock-closed" size={12} style={{ color: '#565656' }} /> Your personal
              messages are <Text style={{ color: colors.teal }}>end-to-end-encrypted</Text>
            </Text>
          </View>
        </ScrollView>
      )}
      <TouchableOpacity style={styles.fab} onPress={handleFabPress}>
        <View style={styles.fabContainer}>
          <Ionicons name="chatbox-ellipses" size={24} color="white" />
        </View>
      </TouchableOpacity>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  blankContainer: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  chatbotButton: {
    backgroundColor: 'white',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.teal,
    marginTop: 20,
    paddingHorizontal: 20,
    paddingVertical: 12,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 3.84,
    elevation: 5,
  },
  chatbotButtonContent: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  chatbotButtonText: {
    color: colors.teal,
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  chatbotRow: {
    backgroundColor: 'white',
    borderBottomWidth: 0.5,
    borderBottomColor: colors.grey,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  chatbotRowContent: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  chatbotAvatar: {
    alignItems: 'center',
    backgroundColor: colors.teal + '20',
    borderRadius: 25,
    height: 50,
    justifyContent: 'center',
    width: 50,
  },
  chatbotInfo: {
    flex: 1,
    marginLeft: 12,
  },
  chatbotName: {
    fontSize: 16,
    fontWeight: '600',
  },
  chatbotSubtitle: {
    color: colors.grey,
    fontSize: 14,
    marginTop: 2,
  },
  container: {
    flex: 1,
  },
  fab: {
    bottom: 12,
    position: 'absolute',
    right: 12,
  },
  fabContainer: {
    alignItems: 'center',
    backgroundColor: colors.teal,
    borderRadius: 28,
    height: 56,
    justifyContent: 'center',
    width: 56,
  },
  itemCount: {
    color: colors.teal,
    fontSize: 18,
    fontWeight: '400',
    left: 100,
  },
  loadingContainer: {
    alignItems: 'center',
    color: colors.teal,
    flex: 1,
    justifyContent: 'center',
  },
  selectedContactRow: {
    backgroundColor: colors.grey,
  },
  textContainer: {
    fontSize: 16,
  },
  trashBin: {
    color: colors.teal,
    right: 12,
  },
});

Chats.propTypes = {
  setUnreadCount: PropTypes.func,
};

export default Chats;
