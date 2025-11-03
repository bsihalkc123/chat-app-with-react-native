import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  PermissionsAndroid,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  RtcEngine,
  RtcLocalView,
  RtcRemoteView,
  VideoRenderMode,
  ChannelProfile,
  ClientRole,
} from 'react-native-agora';
import { doc, setDoc } from 'firebase/firestore';
import { database } from '../config/firebase';
import { colors } from '../config/constants';
import { AGORA_CONFIG } from '../config/agora';

const Call = ({ route, navigation }) => {
  const { channelName } = route.params;
  const [engine, setEngine] = useState(null);
  const [remoteUid, setRemoteUid] = useState(null);
  const [isJoined, setIsJoined] = useState(false);

  useEffect(() => {
    initializeAgora();
    return () => {
      if (engine) {
        engine.destroy();
      }
    };
  }, []);

  const requestPermissions = async () => {
    if (Platform.OS === 'android') {
      try {
        const granted = await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.CAMERA,
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        ]);

        if (
          granted[PermissionsAndroid.PERMISSIONS.CAMERA] === PermissionsAndroid.RESULTS.GRANTED &&
          granted[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] === PermissionsAndroid.RESULTS.GRANTED
        ) {
          return true;
        } else {
          Alert.alert('Permissions Required', 'Camera and microphone permissions are required for video calls.');
          return false;
        }
      } catch (err) {
        console.warn(err);
        return false;
      }
    }
    return true;
  };

  const initializeAgora = async () => {
    try {
      const hasPermissions = await requestPermissions();
      if (!hasPermissions) {
        navigation.goBack();
        return;
      }

      const agoraEngine = await RtcEngine.createWithContext({
        appId: AGORA_CONFIG.APP_ID,
        channelProfile: ChannelProfile.Communication,
      });

      agoraEngine.addListener('UserJoined', (uid, elapsed) => {
        console.log('User joined:', uid);
        setRemoteUid(uid);
      });

      agoraEngine.addListener('UserOffline', (uid, reason) => {
        console.log('User offline:', uid);
        setRemoteUid(null);
      });

      agoraEngine.addListener('JoinChannelSuccess', (channel, uid, elapsed) => {
        console.log('Joined channel successfully');
        setIsJoined(true);
      });

      agoraEngine.addListener('LeaveChannel', (stats) => {
        console.log('Left channel');
        setIsJoined(false);
        setRemoteUid(null);
      });

      // Enable video
      await agoraEngine.enableVideo();
      await agoraEngine.startPreview();

      // Join the channel
      await agoraEngine.joinChannel(null, channelName, null, 0);

      setEngine(agoraEngine);
    } catch (error) {
      console.error('Error initializing Agora:', error);
      Alert.alert('Error', 'Failed to initialize video call. Please try again.');
      navigation.goBack();
    }
  };

  const leaveCall = async () => {
    try {
      if (engine) {
        await engine.leaveChannel();
        engine.destroy();
      }

      // Clear activeCall in Firestore
      await setDoc(
        doc(database, 'chats', channelName),
        { activeCall: null },
        { merge: true }
      );

      navigation.goBack();
    } catch (error) {
      console.error('Error leaving call:', error);
      navigation.goBack();
    }
  };

  return (
    <View style={styles.container}>
      {/* Local video view (full screen) */}
      <RtcLocalView.SurfaceView
        style={styles.localVideo}
        channelId={channelName}
        renderMode={VideoRenderMode.Hidden}
      />

      {/* Remote video view (overlay in corner) */}
      {remoteUid && (
        <RtcRemoteView.SurfaceView
          style={styles.remoteVideo}
          uid={remoteUid}
          channelId={channelName}
          renderMode={VideoRenderMode.Hidden}
        />
      )}

      {/* Call status */}
      <View style={styles.statusContainer}>
        <Text style={styles.statusText}>
          {isJoined ? (remoteUid ? 'Connected' : 'Waiting for others...') : 'Connecting...'}
        </Text>
      </View>

      {/* Leave call button */}
      <View style={styles.buttonContainer}>
        <TouchableOpacity style={styles.leaveButton} onPress={leaveCall}>
          <Ionicons name="call" size={24} color="white" />
          <Text style={styles.leaveButtonText}>Leave Call</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'black',
  },
  localVideo: {
    flex: 1,
  },
  remoteVideo: {
    position: 'absolute',
    top: 50,
    right: 20,
    width: 120,
    height: 160,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: 'white',
  },
  statusContainer: {
    position: 'absolute',
    top: 50,
    left: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  statusText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
  },
  buttonContainer: {
    position: 'absolute',
    bottom: 50,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  leaveButton: {
    backgroundColor: '#ff4444',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 25,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  leaveButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
});

export default Call; 