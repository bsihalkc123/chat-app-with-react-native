import { useNavigation } from '@react-navigation/native';
import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, SafeAreaView } from 'react-native';
import { doc, query, where, setDoc, orderBy, collection, onSnapshot } from 'firebase/firestore';

import Cell from '../components/Cell';
import { colors } from '../config/constants';
import ContactRow from '../components/ContactRow';
import { auth, database } from '../config/firebase';
import ChatBotService from '../services/ChatBotService';

const Users = () => {
  const navigation = useNavigation();
  const [users, setUsers] = useState([]);
  const [existingChats, setExistingChats] = useState([]);

  useEffect(() => {
    // Create ChatBot user if it doesn't exist
    ChatBotService.createChatBotUser();

    const collectionUserRef = collection(database, 'users');
    const q = query(collectionUserRef, orderBy('name', 'asc'));
    const unsubscribeUsers = onSnapshot(q, (snapshot) => {
      setUsers(snapshot.docs);
    });

    // Get existing chats to avoid creating duplicate chats
    const collectionChatsRef = collection(database, 'chats');
    const q2 = query(
      collectionChatsRef,
      where('users', 'array-contains', {
        email: auth?.currentUser?.email,
        name: auth?.currentUser?.displayName,
        deletedFromChat: false,
      }),
      where('groupName', '==', '')
    );
    const unsubscribeChats = onSnapshot(q2, (snapshot) => {
      const existing = snapshot.docs.map((existingChat) => ({
        chatId: existingChat.id,
        userEmails: existingChat.data().users,
      }));
      setExistingChats(existing);
    });

    return () => {
      unsubscribeUsers();
      unsubscribeChats();
    };
  }, []);

  const handleNewGroup = useCallback(() => {
    navigation.navigate('Group');
  }, [navigation]);

  const handleNewUser = useCallback(() => {
    alert('New user');
  }, []);

  const handleChatBotNavigation = useCallback(async () => {
    try {
      const chatId = await ChatBotService.createChatBotChat(auth.currentUser);
      navigation.navigate('Chat', { 
        id: chatId, 
        chatName: ChatBotService.getChatBotConfig().name 
      });
    } catch (error) {
      console.error('Error creating ChatBot chat:', error);
    }
  }, [navigation]);

  const handleNavigate = useCallback(
    (user) => {
      // Check if this is the ChatBot user
      if (ChatBotService.isChatBotUser(user.data().email)) {
        handleChatBotNavigation();
        return;
      }

      let navigationChatID = '';
      let messageYourselfChatID = '';

      existingChats.forEach((existingChat) => {
        const isCurrentUserInTheChat = existingChat.userEmails.some(
          (e) => e.email === auth?.currentUser?.email
        );
        const isMessageYourselfExists = existingChat.userEmails.filter(
          (e) => e.email === user.data().email
        ).length;

        if (
          isCurrentUserInTheChat &&
          existingChat.userEmails.some((e) => e.email === user.data().email)
        ) {
          navigationChatID = existingChat.chatId;
        }

        if (isMessageYourselfExists === 2) {
          messageYourselfChatID = existingChat.chatId;
        }

        if (auth?.currentUser?.email === user.data().email) {
          navigationChatID = '';
        }
      });

      if (messageYourselfChatID) {
        navigation.navigate('Chat', { id: messageYourselfChatID, chatName: handleName(user) });
      } else if (navigationChatID) {
        navigation.navigate('Chat', { id: navigationChatID, chatName: handleName(user) });
      } else {
        // Creates new chat
        const newRef = doc(collection(database, 'chats'));
        setDoc(newRef, {
          lastUpdated: Date.now(),
          groupName: '', // It is not a group chat
          users: [
            {
              email: auth?.currentUser?.email,
              name: auth?.currentUser?.displayName,
              avatar: auth?.currentUser?.photoURL || null,
              deletedFromChat: false,
            },
            { 
              email: user.data().email, 
              name: user.data().name, 
              avatar: user.data().avatar || null,
              deletedFromChat: false 
            },
          ],
          userEmails: [auth?.currentUser?.email, user.data().email],
          lastAccess: [
            { email: auth?.currentUser?.email, date: Date.now() },
            { email: user.data().email, date: '' },
          ],
          messages: [],
        }).then(() => {
          navigation.navigate('Chat', { id: newRef.id, chatName: handleName(user) });
        });
      }
    },
    [existingChats, handleName, navigation, handleChatBotNavigation]
  );

  const handleSubtitle = useCallback(
    (user) => {
      if (user.data().email === auth?.currentUser?.email) {
        return 'Message yourself';
      }
      if (ChatBotService.isChatBotUser(user.data().email)) {
        return 'AI Assistant - Powered by Gemini';
      }
      return 'User status';
    },
    []
  );

  const handleName = useCallback((user) => {
    const { name } = user.data();
    const { email } = user.data();
    if (name) {
      return email === auth?.currentUser?.email ? `${name}*(You)` : name;
    }
    return email || '~ No Name or Email ~';
  }, []);

  return (
    <SafeAreaView style={styles.container}>
      <Cell
        title="New group"
        icon="people"
        tintColor={colors.teal}
        onPress={handleNewGroup}
        style={{ marginTop: 5 }}
      />
      <Cell
        title="New user"
        icon="person-add"
        tintColor={colors.teal}
        onPress={handleNewUser}
        style={{ marginBottom: 10 }}
      />

      {users.length === 0 ? (
        <View style={styles.blankContainer}>
          <Text style={styles.textContainer}>No registered users yet</Text>
        </View>
      ) : (
        <ScrollView>
          <View>
            <Text style={styles.textContainer}>Registered users</Text>
          </View>
          {users
            .filter(user => !ChatBotService.isChatBotUser(user.data().email)) // Filter out ChatBot from Users list
            .map((user) => (
              <React.Fragment key={user.id}>
                <ContactRow
                  name={handleName(user)}
                  subtitle={handleSubtitle(user)}
                  onPress={() => handleNavigate(user)}
                  showForwardIcon={false}
                  avatar={user.data().avatar}
                />
              </React.Fragment>
            ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  blankContainer: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  container: {
    flex: 1,
  },
  textContainer: {
    fontSize: 16,
    fontWeight: '300',
    marginLeft: 16,
  },
});

export default Users;
