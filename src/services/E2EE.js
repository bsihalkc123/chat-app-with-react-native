import 'react-native-get-random-values';
import * as SecureStore from 'expo-secure-store';
import nacl from 'tweetnacl';
import * as naclUtil from 'tweetnacl-util';
import { doc, getDoc, setDoc } from 'firebase/firestore';

import { auth, database } from '../config/firebase';

// Constants
const SECURESTORE_PRIVATE_KEY = 'e2ee_private_key_ed25519';
const SECURESTORE_PUBLIC_KEY_CACHE = 'e2ee_public_key_cache';
const E2EE_VERSION = 'v1-nacl-box';

// Helper encoders
const toBase64 = (u8) => naclUtil.encodeBase64(u8);
const fromBase64 = (b64) => naclUtil.decodeBase64(b64);
const encodeUTF8 = (u8) => naclUtil.encodeUTF8(u8);
const decodeUTF8 = (str) => naclUtil.decodeUTF8(str);

// Public API
const E2EE = {
  async getOrCreateKeyPairForCurrentUser() {
    const currentUser = auth.currentUser;
    if (!currentUser) return null;

    // Check Firestore for existing keys
    const userRef = doc(database, 'users', currentUser.email);
    const existing = await getDoc(userRef);
    if (existing.exists()) {
      const { privateKey: cloudPrivateKeyB64, publicKey: cloudPublicKeyB64 } = existing.data();
      if (cloudPrivateKeyB64 && cloudPublicKeyB64) {
        // Cache locally and return
        await SecureStore.setItemAsync(SECURESTORE_PRIVATE_KEY, cloudPrivateKeyB64);
        return { privateKey: cloudPrivateKeyB64 };
      }
    }

    // Generate new keypair (Curve25519 for box)
    const keyPair = nacl.box.keyPair();
    const privateKeyB64 = toBase64(keyPair.secretKey);
    const publicKeyB64 = toBase64(keyPair.publicKey);

    // Store private key securely on device (cache)
    await SecureStore.setItemAsync(SECURESTORE_PRIVATE_KEY, privateKeyB64);

    // Upsert both keys to Firestore user doc (demo-mode)
    await setDoc(userRef, {
      id: currentUser.uid,
      email: currentUser.email,
      name: currentUser.displayName || currentUser.email,
      about: existing.exists() ? existing.data().about || 'Available' : 'Available',
      publicKey: publicKeyB64,
      privateKey: privateKeyB64,
    }, { merge: true });

    return { privateKey: privateKeyB64 };
  },

  async ensureKeysOnLogin(currentUser) {
    if (!currentUser) return;
    const userRef = doc(database, 'users', currentUser.email);
    const snap = await getDoc(userRef);
    const localPrivateKeyB64 = await SecureStore.getItemAsync(SECURESTORE_PRIVATE_KEY);
    const cloudPrivateKeyB64 = snap.exists() ? snap.data().privateKey : null;

    if (localPrivateKeyB64) {
      // Ensure cloud has keys; if missing, write them
      if (!snap.exists() || !snap.data().publicKey || !snap.data().privateKey) {
        const keyPair = nacl.box.keyPair.fromSecretKey(fromBase64(localPrivateKeyB64));
        await setDoc(userRef, {
          id: currentUser.uid,
          email: currentUser.email,
          name: currentUser.displayName || currentUser.email,
          about: snap.exists() ? snap.data().about || 'Available' : 'Available',
          publicKey: toBase64(keyPair.publicKey),
          privateKey: localPrivateKeyB64,
        }, { merge: true });
      }
      return;
    }

    if (cloudPrivateKeyB64) {
      await SecureStore.setItemAsync(SECURESTORE_PRIVATE_KEY, cloudPrivateKeyB64);
      return;
    }

    // No keys anywhere: create fresh and store
    await this.getOrCreateKeyPairForCurrentUser();
  },

  async clearLocalKeys() {
    try {
      await SecureStore.deleteItemAsync(SECURESTORE_PRIVATE_KEY);
      await SecureStore.deleteItemAsync(SECURESTORE_PUBLIC_KEY_CACHE);
    } catch (e) {
      // ignore
    }
  },

  async getUserPublicKeyB64(userEmail) {
    if (!userEmail) return null;
    const userRef = doc(database, 'users', userEmail);
    const snap = await getDoc(userRef);
    if (!snap.exists()) return null;
    return snap.data().publicKey || null;
  },

  getOtherParticipantEmail(chatData) {
    if (!chatData || !Array.isArray(chatData.users)) return null;
    if (!auth.currentUser) return null;
    const me = auth.currentUser.email;
    const other = chatData.users.find((u) => u.email !== me);
    return other ? other.email : me;
  },

  isDirectHumanChat(chatData) {
    // Direct chats have empty groupName and are not chatbot chats
    const isGroup = !!(chatData && chatData.groupName);
    const isChatBot = chatData && chatData.isChatBotChat === true;
    return !isGroup && !isChatBot;
  },

  async encryptForDirectChat(chatData, plaintext) {
    if (!this.isDirectHumanChat(chatData)) return null;
    if (!plaintext || plaintext.length === 0) return null;

    const currentUser = auth.currentUser;
    if (!currentUser) return null;

    // Get recipient public key
    const recipientEmail = this.getOtherParticipantEmail(chatData);
    const recipientPublicKeyB64 = await this.getUserPublicKeyB64(recipientEmail);
    if (!recipientPublicKeyB64) return null;

    // Get sender private/public
    const privateKeyB64 = await SecureStore.getItemAsync(SECURESTORE_PRIVATE_KEY);
    if (!privateKeyB64) return null;

    const senderKeyPair = nacl.box.keyPair.fromSecretKey(fromBase64(privateKeyB64));
    const recipientPublicKey = fromBase64(recipientPublicKeyB64);

    // Encrypt
    const nonce = nacl.randomBytes(nacl.box.nonceLength);
    const messageU8 = decodeUTF8(plaintext);
    const box = nacl.box(messageU8, nonce, recipientPublicKey, senderKeyPair.secretKey);

    return {
      e2ee: true,
      version: E2EE_VERSION,
      nonce: toBase64(nonce),
      ciphertext: toBase64(box),
      sender: currentUser.email,
      senderPublicKey: toBase64(senderKeyPair.publicKey),
    };
  },

  async decryptMessageIfNeeded(chatData, message) {
    try {
      if (!this.isDirectHumanChat(chatData)) return message;
      // Backward compatibility: if no e2ee payload, return as-is
      // Support two formats: top-level fields or nested in e2eePayload
      const payload = message.e2eePayload || message;
      if (!message || !message.e2ee || !payload.version || !payload.nonce || !payload.ciphertext) {
        return message;
      }

      const currentUser = auth.currentUser;
      if (!currentUser) return message;

      const privateKeyB64 = await SecureStore.getItemAsync(SECURESTORE_PRIVATE_KEY);
      if (!privateKeyB64) return message;

      const mySecretKey = fromBase64(privateKeyB64);

      // Determine which public key to use for open()
      // If I am the sender, use recipient's public key; otherwise use sender's public key
      const iAmSender = (message?.user?._id || payload.sender) === (auth.currentUser?.email);
      let otherPartyPublicKeyB64 = null;
      if (iAmSender) {
        const otherEmail = this.getOtherParticipantEmail(chatData);
        otherPartyPublicKeyB64 = await this.getUserPublicKeyB64(otherEmail);
      } else {
        otherPartyPublicKeyB64 = payload.senderPublicKey || await this.getUserPublicKeyB64(message.user?._id || payload.sender);
      }
      if (!otherPartyPublicKeyB64) return message;

      const shared = nacl.box.open(
        fromBase64(payload.ciphertext),
        fromBase64(payload.nonce),
        fromBase64(otherPartyPublicKeyB64),
        mySecretKey
      );

      if (!shared) return { ...message, text: '[Unable to decrypt message]' };

      const decryptedText = encodeUTF8(shared);
      return {
        ...message,
        text: decryptedText,
      };
    } catch (e) {
      return { ...message, text: '[Unable to decrypt message]' };
    }
  },
};

export default E2EE;


